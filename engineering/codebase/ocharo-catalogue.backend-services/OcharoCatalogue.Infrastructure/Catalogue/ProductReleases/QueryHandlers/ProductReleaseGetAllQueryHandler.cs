using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.QueryHandlers;

/// <summary>Handles <see cref="ProductReleaseGetAllQuery"/>.</summary>
public sealed class ProductReleaseGetAllQueryHandler(IProductReleaseRepository releases)
    : IQueryHandler<ProductReleaseGetAllQuery, AppResult<ProductReleasePage>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleasePage>> HandleAsync(
        ProductReleaseGetAllQuery request,
        CancellationToken ct)
    {
        return AppResult<ProductReleasePage>.Ok(await releases.GetPageAsync(request.Page, ct));
    }
}
