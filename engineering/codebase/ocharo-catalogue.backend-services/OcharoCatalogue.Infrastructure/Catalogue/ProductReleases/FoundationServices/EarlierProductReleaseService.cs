using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides what an older product release shows, for putting it back.</summary>
public sealed class EarlierProductReleaseService(IProductReleaseRepository releases)
{
    /// <summary>Gets a release's content; withdrawn, or with its content deleted, it is a conflict.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<AppResult<ProductReleaseSnapshot>> GetAsync(Guid id, CancellationToken ct)
    {
        if (await releases.FindAsync(id, ct) is not { } release)
        {
            return AppResult<ProductReleaseSnapshot>.Fail(CatalogueErrors.NotFound("Product release"));
        }

        if (release.WithdrawnAtUtc is not null)
        {
            return AppResult<ProductReleaseSnapshot>.Fail(CatalogueErrors.Conflict(
                $"Release {release.Revision} was withdrawn. Publish the products as they are saved now instead.",
                CatalogueProblemReasons.ReleaseWithdrawn));
        }

        return await releases.FindSnapshotAsync(id, ct) is { } snapshot
            ? AppResult<ProductReleaseSnapshot>.Ok(snapshot)
            : AppResult<ProductReleaseSnapshot>.Fail(CatalogueErrors.Conflict(
                $"What release {release.Revision} showed is no longer kept, only its history.",
                CatalogueProblemReasons.SnapshotDeleted));
    }
}
