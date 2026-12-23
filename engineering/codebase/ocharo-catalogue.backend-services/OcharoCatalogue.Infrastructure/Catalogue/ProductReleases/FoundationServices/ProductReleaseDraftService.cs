using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the product release that the saved products, collections and settings make now.</summary>
public sealed class ProductReleaseDraftService(
    ICatalogueRepository repository,
    IProductReleaseRepository releases,
    CatalogueSettingsService settings)
{
    /// <summary>Builds a release of the saved products, collections and settings.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft> BuildAsync(CancellationToken ct)
    {
        // Read first: a save that lands in between then counts as later than this release, never as part of it.
        var sources = await releases.GetSourcesAsync(ct);
        var current = await settings.GetAsync(ct);
        var products = (await repository.GetProductsAsync(new ProductCriteria(Status: ProductStatus.Active), ct))
            .OrderBy(record => record.SortOrder)
            .ThenBy(record => record.GarmentType, StringComparer.Ordinal)
            .ThenBy(record => record.Id, StringComparer.Ordinal)
            .Select(record => (Record: record, Document: CatalogueJson.Read<ProductDocument>(record.Json)))
            .Where(row => CatalogueLocales.All.Any(code => ProductPublicationEligibility.Eligible(row.Document, code)))
            .Select(row => ReleasedProductMapper.ToReleased(
                row.Document,
                row.Record.Revision,
                row.Record.UpdatedAt))
            .ToArray();
        var released = products.Select(product => product.Id).ToHashSet(StringComparer.Ordinal);
        var collections = (await repository.GetCollectionsAsync(ct))
            .Select(record => CatalogueJson.Read<CollectionDocument>(record.Json))
            .Where(collection => collection.IsPublished)
            .OrderBy(collection => collection.SortOrder)
            .ThenBy(collection => collection.Id, StringComparer.Ordinal)
            .Select(collection => new ReleasedCollection(
                collection.Id,
                collection.Names,
                collection.Description,
                collection.ProductIds.Where(released.Contains).ToArray()))
            .ToArray();
        var snapshot = new ProductReleaseSnapshot(
            current.BrandName,
            current.Currency,
            current.PriceNote,
            current.GarmentTypes,
            collections,
            products);
        return new ProductReleaseDraft(snapshot, sources);
    }
}
