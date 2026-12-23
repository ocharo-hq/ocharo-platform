using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.CommandHandlers;

/// <summary>Handles <see cref="ProductReleasePublishCommand"/>.</summary>
public sealed class ProductReleasePublishCommandHandler(
    ProductReleaseDraftService drafts,
    ProductReleasePublicationService publications)
    : ICommandHandler<ProductReleasePublishCommand, AppResult<ProductReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseSummary>> HandleAsync(
        ProductReleasePublishCommand request,
        CancellationToken ct)
    {
        return await publications.PublishAsync(
            await drafts.BuildAsync(ct),
            request.Approval,
            null,
            ct);
    }
}
