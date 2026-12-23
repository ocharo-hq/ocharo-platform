using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.QueryHandlers;

/// <summary>Handles <see cref="ProductReleaseGetByIdQuery"/>.</summary>
public sealed class ProductReleaseGetByIdQueryHandler(IProductReleaseRepository releases)
    : IQueryHandler<ProductReleaseGetByIdQuery, AppResult<ProductReleaseDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseDetail>> HandleAsync(
        ProductReleaseGetByIdQuery request,
        CancellationToken ct)
    {
        return await releases.FindAsync(request.Id, ct) is { } release
            ? AppResult<ProductReleaseDetail>.Ok(
                new ProductReleaseDetail(release, await releases.FindSnapshotAsync(release.Id, ct)))
            : AppResult<ProductReleaseDetail>.Fail(CatalogueErrors.NotFound("Product release"));
    }
}
