using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;

/// <summary>Handles <see cref="ProductRestoreCommand"/>.</summary>
public sealed class ProductRestoreCommandHandler(
    ICatalogueRepository repository,
    CatalogueSettingsService settings,
    ProductSaveService products,
    ProductDetailService details) : ICommandHandler<ProductRestoreCommand, AppResult<ProductDetail>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<ProductDetail>> HandleAsync(ProductRestoreCommand request, CancellationToken ct)
    {
        var record = await repository.FindProductAsync(request.Id, ct);
        if (record is null)
        {
            return AppResult<ProductDetail>.Fail(CatalogueErrors.NotFound("Product"));
        }

        if (record.Revision != request.ExpectedRevision)
        {
            return AppResult<ProductDetail>.Fail(CatalogueErrors.StaleProduct(record.Revision));
        }

        var snapshot = await repository.FindRevisionAsync(
            request.Id,
            request.Revision,
            ct);
        if (snapshot is null)
        {
            return AppResult<ProductDetail>.Fail(CatalogueErrors.NotFound("Revision"));
        }

        var document = CatalogueJson.Read<ProductDocument>(snapshot.Json);
        if (ProductActivationPolicy.Problem(document) is { } problem)
        {
            return AppResult<ProductDetail>.Fail(
                CatalogueErrors.Invalid($"Cannot restore an active product: {problem}."));
        }

        var offered = (await settings.GetAsync(ct)).GarmentTypes;
        if (document.GarmentType != record.GarmentType
            && offered.All(garment => garment.Key != document.GarmentType))
        {
            return AppResult<ProductDetail>.Fail(CatalogueErrors.Invalid(
                $"Cannot restore revision {request.Revision}: settings no longer have its garment type "
                + $"'{document.GarmentType}'. Add it there first."));
        }

        var saved = await products.UpdateAsync(
            record,
            document,
            request.ExpectedRevision,
            $"Restored revision {request.Revision}",
            ct);
        return AppResult<ProductDetail>.Ok(await details.GetAsync(saved, ct));
    }
}
