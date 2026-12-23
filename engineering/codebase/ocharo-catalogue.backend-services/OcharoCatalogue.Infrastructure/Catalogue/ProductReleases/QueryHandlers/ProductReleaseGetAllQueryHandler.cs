using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.QueryHandlers;

/// <summary>Handles <see cref="ProductReleaseGetAllQuery"/>.</summary>
public sealed class ProductReleaseGetAllQueryHandler(IProductReleaseRepository releases)
    : IQueryHandler<ProductReleaseGetAllQuery, AppResult<IReadOnlyList<ProductReleaseSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<ProductReleaseSummary>>> HandleAsync(
        ProductReleaseGetAllQuery request,
        CancellationToken ct)
    {
        return AppResult<IReadOnlyList<ProductReleaseSummary>>.Ok(await releases.GetAllAsync(ct));
    }
}
