using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Policies;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;

/// <summary>Handles <see cref="ProductStatusBulkSetCommand"/>.</summary>
public sealed class ProductStatusBulkSetCommandHandler(ProductSaveService products)
    : ICommandHandler<ProductStatusBulkSetCommand, AppResult<BulkResult>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<BulkResult>> HandleAsync(ProductStatusBulkSetCommand request, CancellationToken ct)
    {
        var input = request.Input;
        if (!ProductStatus.All.Contains(input.Status))
        {
            return AppResult<BulkResult>.Fail(CatalogueErrors.Invalid("Unknown product status."));
        }

        var result = await products.UpdateRangeAsync(
            input.ProductIds,
            document => Decide(document, input.Status),
            ct);
        return AppResult<BulkResult>.Ok(result);
    }

    private static ProductBulkDecision Decide(ProductDocument document, string status)
    {
        if (document.Status == status)
        {
            return ProductBulkDecision.None;
        }

        var next = document with { Status = status };
        if (ProductActivationPolicy.Problem(next) is { } problem)
        {
            return ProductBulkDecision.Refused(problem);
        }

        return ProductBulkDecision.To(next, $"Status {document.Status} → {status}");
    }
}
