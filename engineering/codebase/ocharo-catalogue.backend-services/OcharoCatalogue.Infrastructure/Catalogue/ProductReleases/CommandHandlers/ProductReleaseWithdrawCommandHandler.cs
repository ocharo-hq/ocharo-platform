using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Constants;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.CommandHandlers;

/// <summary>Handles <see cref="ProductReleaseWithdrawCommand"/>.</summary>
public sealed partial class ProductReleaseWithdrawCommandHandler(
    IProductReleaseRepository releases,
    TimeProvider timeProvider,
    ILogger<ProductReleaseWithdrawCommandHandler> logger)
    : ICommandHandler<ProductReleaseWithdrawCommand, AppResult<ProductReleaseSummary>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductReleaseSummary>> HandleAsync(
        ProductReleaseWithdrawCommand request,
        CancellationToken ct)
    {
        if (ProductReleaseTexts.ToKept(request.Reason) is not { } reason)
        {
            return AppResult<ProductReleaseSummary>.Fail(CatalogueErrors.Invalid(
                $"Say why the release is withdrawn, in at most {ProductReleaseLimits.MaximumTextLength} characters."));
        }

        var withdrawn = await releases.WithdrawAsync(
            request.Id,
            reason,
            timeProvider.GetUtcNow(),
            ct);
        LogProductsWithdrawn(withdrawn.Id, withdrawn.Revision);
        return AppResult<ProductReleaseSummary>.Ok(withdrawn);
    }

    [LoggerMessage(EventId = 8294, Level = LogLevel.Information,
        Message = "Product release {ReleaseId}, number {Revision}, withdrawn; the public feed shows no product")]
    private partial void LogProductsWithdrawn(Guid releaseId, int revision);
}
