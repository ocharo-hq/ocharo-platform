using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;

/// <summary>Handles <see cref="ProductCreateCommand"/>.</summary>
public sealed class ProductCreateCommandHandler(
    ICatalogueRepository repository,
    CatalogueSettingsService settings,
    ProductSaveService products,
    ProductDetailService details) : ICommandHandler<ProductCreateCommand, AppResult<ProductDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductDetail>> HandleAsync(ProductCreateCommand request, CancellationToken ct)
    {
        var input = request.Input;
        var current = await settings.GetAsync(ct);
        var garmentType = input.GarmentType.Trim();
        var variant = string.IsNullOrWhiteSpace(input.VariantCode)
            ? ProductVariants.Next(await repository.GetProductIdsAsync(null, ct), garmentType)
            : input.VariantCode.Trim();
        var id = string.IsNullOrWhiteSpace(input.Id) ? $"{garmentType}-{variant}" : input.Id.Trim();
        ProductInputNormalizer.RequireFreeId(id);
        var document = ProductInputNormalizer.ToDocument(
            input with { VariantCode = variant },
            id,
            current,
            ProductCurrentParts.None);
        var record = await products.CreateAsync(
            document,
            ProductHistoryLines.Summary(input.ChangeSummary, "Created"),
            ct);
        return AppResult<ProductDetail>.Ok(await details.GetAsync(record, ct));
    }
}
