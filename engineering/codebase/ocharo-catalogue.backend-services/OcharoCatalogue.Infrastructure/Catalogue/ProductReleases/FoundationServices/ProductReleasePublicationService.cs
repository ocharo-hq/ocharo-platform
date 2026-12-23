using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Constants;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Hashers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the review and the publish of a product release, a new one or an older one put back.</summary>
public sealed partial class ProductReleasePublicationService(
    IProductReleaseRepository releases,
    LatestProductReleaseService latestReleases,
    IMediaStore media,
    TimeProvider timeProvider,
    ILogger<ProductReleasePublicationService> logger)
{
    private const int MaximumNamedRemovals = 5;

    /// <summary>Compares a release with the live one, under the fingerprint its publish has to name.</summary>
    /// <param name="next">What the release would show.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseChanges> ReviewAsync(ProductReleaseSnapshot next, CancellationToken ct)
    {
        var live = await FindLiveAsync(ct);
        var difference = ProductReleaseComparison.Compare(live?.Snapshot, next);
        return new ProductReleaseChanges(
            ProductReleaseFingerprint.Create(live?.Release.Id, next),
            live?.Release,
            next.Products.Count,
            next.Collections.Count,
            difference.HasChanges,
            difference.Products,
            difference.Collections,
            difference.Feed,
            difference.Removals);
    }

    /// <summary>Publishes a release, when it changes exactly what the person agreed to.</summary>
    /// <param name="draft">The release.</param>
    /// <param name="approval">What the person agreed to.</param>
    /// <param name="sourceReleaseId">The older release it puts back; null for one of the saved products.</param>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task<AppResult<ProductReleaseSummary>> PublishAsync(
        ProductReleaseDraft draft,
        ProductReleaseApproval approval,
        Guid? sourceReleaseId,
        CancellationToken ct)
    {
        if (ProductReleaseTexts.ToKept(approval.Note) is not { } note)
        {
            return AppResult<ProductReleaseSummary>.Fail(CatalogueErrors.Invalid(
                "Say why the products are published, in at most "
                + $"{ProductReleaseLimits.MaximumTextLength} characters."));
        }

        var live = await FindLiveAsync(ct);
        if (approval.Fingerprint != ProductReleaseFingerprint.Create(live?.Release.Id, draft.Snapshot))
        {
            return AppResult<ProductReleaseSummary>.Fail(CatalogueErrors.StaleChanges());
        }

        var problem = DifferenceProblem(
            live,
            draft.Snapshot,
            approval.IsRemovalAllowed)
            ?? await ImageProblemAsync(
                live?.Snapshot,
                draft.Snapshot,
                ct);
        if (problem is not null)
        {
            return AppResult<ProductReleaseSummary>.Fail(problem);
        }

        var published = await releases.PublishAsync(
            draft,
            note,
            live?.Release.Id,
            sourceReleaseId,
            timeProvider.GetUtcNow(),
            ct);
        LogProductsPublished(
            published.Id,
            published.Revision,
            published.ProductCount,
            sourceReleaseId);
        return AppResult<ProductReleaseSummary>.Ok(published);
    }

    private async Task<LatestProductRelease?> FindLiveAsync(CancellationToken ct)
    {
        return await latestReleases.FindAsync(ct) is { Release.IsLive: true } live ? live : null;
    }

    private static AppError? DifferenceProblem(
        LatestProductRelease? live,
        ProductReleaseSnapshot next,
        bool isRemovalAllowed)
    {
        var difference = ProductReleaseComparison.Compare(live?.Snapshot, next);
        if (!difference.HasChanges)
        {
            return CatalogueErrors.Conflict(
                live is null
                    ? "No product can be public yet. Activate one with an approved name and an image first."
                    : $"The public site already shows this, as release {live.Release.Revision}.",
                CatalogueProblemReasons.NothingChanged);
        }

        return isRemovalAllowed || difference.Removals.Count == 0 ? null : WouldRemove(difference.Removals);
    }

    // The problem Desk's publish answers too, so one dialog can ask for both.
    private static AppError WouldRemove(IReadOnlyList<string> removals)
    {
        var named = string.Join(", ", removals.Take(MaximumNamedRemovals));
        if (removals.Count > MaximumNamedRemovals)
        {
            named += $" and {removals.Count - MaximumNamedRemovals} more";
        }

        return CatalogueErrors.Conflict(
            $"Publishing would remove {named} from the public site. "
            + "Restore it first, or publish with allowRemovals to let it go.",
            CatalogueProblemReasons.PublicationWouldRemove,
            new Dictionary<string, object?> { ["removed"] = removals });
    }

    // The live release's images were checked when it was published, so only the new ones are read here.
    private async Task<AppError?> ImageProblemAsync(
        ProductReleaseSnapshot? live,
        ProductReleaseSnapshot next,
        CancellationToken ct)
    {
        var shown = (live?.Products ?? [])
            .SelectMany(product => product.Images)
            .Select(image => image.Sha256)
            .ToHashSet(StringComparer.Ordinal);
        var added = next.Products
            .SelectMany(product => product.Images.Select(image => (Product: product, image.Sha256)))
            .Where(image => !shown.Contains(image.Sha256))
            .ToArray();
        var checks = await media.CheckRangeAsync(
            added.Select(image => image.Sha256).Distinct(StringComparer.Ordinal).ToArray(),
            ct);
        if (checks.Values.Contains(MediaCheck.Unavailable))
        {
            return CatalogueErrors.FilesUnavailable("The new images could not be read. Try again shortly.");
        }

        var broken = added
            .Where(image => checks[image.Sha256] != MediaCheck.Ok)
            .Select(image => image.Product.Id)
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        return broken.Length == 0
            ? null
            : CatalogueErrors.Invalid(
                $"An image is missing or damaged: {string.Join(", ", broken)}. Upload it again before publishing.");
    }

    [LoggerMessage(EventId = 8293, Level = LogLevel.Information,
        Message = "Product release {ReleaseId} published as number {Revision}: {Products} products, from {SourceId}")]
    private partial void LogProductsPublished(
        Guid releaseId,
        int revision,
        int products,
        Guid? sourceId);
}
