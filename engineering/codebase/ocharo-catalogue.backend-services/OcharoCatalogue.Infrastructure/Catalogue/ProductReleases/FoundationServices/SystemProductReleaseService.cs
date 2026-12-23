using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the product releases the host makes itself: the first one, and one after a rollback.</summary>
/// <remarks>Run at every boot; each release is written once across hosts, whole or not at all.</remarks>
public sealed partial class SystemProductReleaseService(
    IProductReleaseRepository releases,
    ProductReleaseDraftService drafts,
    TimeProvider timeProvider,
    ILogger<SystemProductReleaseService> logger)
{
    private const string FirstNote = "First release: the products the public feed showed before releases.";

    private const string RollbackNote =
        "Release after a rollback: products, collections or settings were saved by a version that makes no releases.";

    /// <summary>Makes the release the public feed needs before the first request, when it needs one.</summary>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task EnsureAsync(CancellationToken ct)
    {
        var latest = await releases.FindLatestAsync(ct);

        // A withdrawal is a person's decision, so no boot undoes it.
        if (latest is not null
            && (!latest.IsLive || !await releases.HasLaterSaveOfEarlierBuildAsync(latest.Id, ct)))
        {
            return;
        }

        var draft = await drafts.BuildAsync(ct);
        if (latest is null && draft.Snapshot.Products.Count == 0)
        {
            // An empty first release would tell every site that all products were taken down.
            LogNothingToRelease();
            return;
        }

        var isAdded = await releases.TryAddBySystemAsync(
            draft,
            latest is null ? FirstNote : RollbackNote,
            latest?.Id,
            timeProvider.GetUtcNow(),
            ct);
        if (!isAdded)
        {
            return;
        }

        if (latest is null)
        {
            LogFirstRelease(draft.Snapshot.Products.Count, draft.Snapshot.Collections.Count);
        }
        else
        {
            LogReleaseAfterRollback(latest.Revision, draft.Snapshot.Products.Count);
        }
    }

    [LoggerMessage(EventId = 8291, Level = LogLevel.Information,
        Message = "First product release made of {Products} products and {Collections} collections")]
    private partial void LogFirstRelease(int products, int collections);

    [LoggerMessage(EventId = 8292, Level = LogLevel.Warning,
        Message = "No product is public yet, so there is no product release and the public feed answers 503")]
    private partial void LogNothingToRelease();

    [LoggerMessage(EventId = 8295, Level = LogLevel.Warning,
        Message = "A version without releases saved after release {Revision}; {Products} products released as saved")]
    private partial void LogReleaseAfterRollback(int revision, int products);
}
