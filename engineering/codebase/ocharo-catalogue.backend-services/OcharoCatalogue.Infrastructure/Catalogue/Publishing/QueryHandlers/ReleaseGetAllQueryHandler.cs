using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Hashers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="ReleaseGetAllQuery"/>.</summary>
public sealed class ReleaseGetAllQueryHandler(IDesignRepository designs, ICatalogueRepository repository)
    : IQueryHandler<ReleaseGetAllQuery, AppResult<IReadOnlyList<CatalogueReleaseSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<CatalogueReleaseSummary>>> HandleAsync(
        ReleaseGetAllQuery request,
        CancellationToken ct)
    {
        if (await designs.GetAsync(request.DesignId, ct) is not { } design)
        {
            return AppResult<IReadOnlyList<CatalogueReleaseSummary>>.Fail(CatalogueErrors.NotFound("Catalogue design"));
        }

        var releases = await designs.ReleasesAsync(request.DesignId, ct);
        var unchanged = await UnchangedAsync(
            releases.Where(release => release.Record.DesignRevision == design.Revision).ToArray(),
            ct);
        return AppResult<IReadOnlyList<CatalogueReleaseSummary>>.Ok(releases
            .Select(release => ReleaseSummaries.ToSummary(
                release.Record,
                release.IsCurrent,
                !unchanged.Contains(release.Record.Id)))
            .ToArray());
    }

    // The check a publish makes, on the products of the releases a newer design revision has not outdated already.
    private async Task<IReadOnlySet<Guid>> UnchangedAsync(IReadOnlyList<StoredRelease> releases, CancellationToken ct)
    {
        if (releases.Count == 0)
        {
            return new HashSet<Guid>();
        }

        var productIds = releases.ToDictionary(
            release => release.Record.Id,
            release => CatalogueJson.Read<string[]>(release.Record.ProductIdsJson));
        var wanted = productIds.Values.SelectMany(ids => ids).Distinct(StringComparer.Ordinal).ToArray();
        var products = await repository.GetProductsAsync(new ProductCriteria(Ids: wanted), ct);
        var settings = await repository.FindSettingsAsync(ct);
        return releases
            .Where(release => release.Record.Fingerprint == DesignFingerprint.Create(
                products,
                settings,
                productIds[release.Record.Id]))
            .Select(release => release.Record.Id)
            .ToHashSet();
    }
}
