using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.QueryHandlers;

/// <summary>Handles <see cref="ProductReleaseChangesGetQuery"/>.</summary>
public sealed class ProductReleaseChangesGetQueryHandler(
    ProductReleaseDraftService drafts,
    EarlierProductReleaseService earlierReleases,
    ProductReleasePublicationService publications)
    : IQueryHandler<ProductReleaseChangesGetQuery, AppResult<ProductReleaseChanges>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseChanges>> HandleAsync(
        ProductReleaseChangesGetQuery request,
        CancellationToken ct)
    {
        var next = request.Id is { } id
            ? await earlierReleases.GetAsync(id, ct)
            : AppResult<ProductReleaseSnapshot>.Ok((await drafts.BuildAsync(ct)).Snapshot);
        return await next.Match(
            async found => AppResult<ProductReleaseChanges>.Ok(await publications.ReviewAsync(found.Data, ct)),
            fail => Task.FromResult(AppResult<ProductReleaseChanges>.Fail(fail.Error)));
    }
}
