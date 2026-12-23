using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.CommandHandlers;

/// <summary>Handles <see cref="ProductReleaseActivateCommand"/>.</summary>
public sealed class ProductReleaseActivateCommandHandler(
    EarlierProductReleaseService earlierReleases,
    ProductReleaseDraftService drafts,
    ProductReleasePublicationService publications)
    : ICommandHandler<ProductReleaseActivateCommand, AppResult<ProductReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseSummary>> HandleAsync(
        ProductReleaseActivateCommand request,
        CancellationToken ct)
    {
        var earlier = await earlierReleases.GetAsync(request.Id, ct);
        return await earlier.Match(
            async found => await publications.PublishAsync(
                await drafts.BuildAgainAsync(
                    request.Id,
                    found.Data,
                    ct),
                request.Approval,
                request.Id,
                ct),
            fail => Task.FromResult(AppResult<ProductReleaseSummary>.Fail(fail.Error)));
    }
}
