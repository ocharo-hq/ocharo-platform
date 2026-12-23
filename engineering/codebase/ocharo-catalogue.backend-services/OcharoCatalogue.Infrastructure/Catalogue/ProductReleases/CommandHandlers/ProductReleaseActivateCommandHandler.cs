using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.CommandHandlers;

/// <summary>Handles <see cref="ProductReleaseActivateCommand"/>.</summary>
public sealed class ProductReleaseActivateCommandHandler(
    IProductReleaseRepository releases,
    EarlierProductReleaseService earlierReleases,
    ProductReleasePublicationService publications)
    : ICommandHandler<ProductReleaseActivateCommand, AppResult<ProductReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseSummary>> HandleAsync(
        ProductReleaseActivateCommand request,
        CancellationToken ct)
    {
        // The saved products stay as they are, so the new release is made beside them as they are now.
        var sources = await releases.GetSourcesAsync(ct);
        var earlier = await earlierReleases.GetAsync(request.Id, ct);
        return await earlier.Match(
            found => publications.PublishAsync(
                new ProductReleaseDraft(found.Data, sources),
                request.Approval,
                request.Id,
                ct),
            fail => Task.FromResult(AppResult<ProductReleaseSummary>.Fail(fail.Error)));
    }
}
