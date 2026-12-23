using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the product release a person may publish: of what is saved now, or an older one again.</summary>
public sealed class ProductReleaseDraftService(ICatalogueRepository repository, CatalogueSettingsService settings)
{
    /// <summary>Builds a release of the saved products, collections and settings.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft> BuildAsync(CancellationToken ct)
    {
        // Read first: a person's save that lands in between then counts as made since this release.
        var personSaves = await repository.GetPersonSavesAsync(ct);
        return new ProductReleaseDraft(await BuildSnapshotAsync(ct), new ProductReleaseSources(personSaves, null));
    }

    /// <summary>Builds what a release of the saved products, collections and settings shows.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseSnapshot> BuildSnapshotAsync(CancellationToken ct)
    {
        var current = await settings.GetAsync(ct);
        var products = (await repository.GetProductsAsync(new ProductCriteria(Status: ProductStatus.Active), ct))
            .OrderBy(record => record.SortOrder)
            .ThenBy(record => record.GarmentType, StringComparer.Ordinal)
            .ThenBy(record => record.Id, StringComparer.Ordinal)
            .Select(record => (Record: record, Document: CatalogueJson.Read<ProductDocument>(record.Json)))
            .Where(row => ProductPublicationEligibility.IsPublic(row.Document))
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
        return new ProductReleaseSnapshot(
            current.BrandName,
            current.Currency,
            current.PriceNote,
            current.GarmentTypes,
            collections,
            products);
    }

    /// <summary>Builds a release that shows an older one again, whatever is saved now.</summary>
    /// <param name="snapshot">What the older one shows.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft> BuildAgainAsync(ProductReleaseSnapshot snapshot, CancellationToken ct)
    {
        var saved = await BuildAsync(ct);
        var hidden = new ProductReleaseHolds(
            snapshot.Products.Select(product => product.Id)
                .Except(saved.Snapshot.Products.Select(product => product.Id), StringComparer.Ordinal)
                .ToArray(),
            snapshot.Collections.Select(collection => collection.Id)
                .Except(saved.Snapshot.Collections.Select(collection => collection.Id), StringComparer.Ordinal)
                .ToArray());
        return new ProductReleaseDraft(snapshot, saved.Sources with { PutBack = hidden });
    }
}
