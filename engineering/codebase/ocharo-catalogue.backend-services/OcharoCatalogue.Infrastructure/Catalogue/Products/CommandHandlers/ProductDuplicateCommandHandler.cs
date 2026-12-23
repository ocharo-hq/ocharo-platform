using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;

/// <summary>Handles <see cref="ProductDuplicateCommand"/>.</summary>
public sealed class ProductDuplicateCommandHandler(
    ICatalogueRepository repository,
    ProductSaveService products,
    ProductDetailService details) : ICommandHandler<ProductDuplicateCommand, AppResult<ProductDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductDetail>> HandleAsync(ProductDuplicateCommand request, CancellationToken ct)
    {
        var record = await repository.FindProductAsync(request.Id, ct);
        if (record is null)
        {
            return AppResult<ProductDetail>.Fail(CatalogueErrors.NotFound("Product"));
        }

        var source = CatalogueJson.Read<ProductDocument>(record.Json);
        var variant = ProductVariants.Next(await repository.GetProductIdsAsync(null, ct), source.GarmentType);
        var additional = (source.Locales.Additional ?? new Dictionary<string, ProductLocale>())
            .ToDictionary(
                entry => entry.Key,
                entry => Draft(entry.Value),
                StringComparer.Ordinal);
        var copy = source with
        {
            Id = $"{source.GarmentType}-{variant}",
            VariantCode = variant,
            Status = ProductStatus.Draft,
            Issues = [],
            Source = null,
            SourceVerbatim = null,
            Locales = new ProductLocales(
                Draft(source.Locales.Uz),
                Draft(source.Locales.Ru),
                Draft(source.Locales.En))
            {
                Additional = additional,
            },
            Pricing = source.Pricing is null ? null : source.Pricing with { Status = PricingStatus.Draft },
            // The pieces on hand are the source's; counted here too, they would be offered twice.
            Stock = null,
        };
        var created = await products.CreateAsync(
            copy,
            $"Duplicated from {source.Id}",
            ct);
        return AppResult<ProductDetail>.Ok(await details.GetAsync(created, ct));
    }

    private static ProductLocale Draft(ProductLocale locale)
    {
        return locale with { Status = LocaleStatus.Draft };
    }
}
