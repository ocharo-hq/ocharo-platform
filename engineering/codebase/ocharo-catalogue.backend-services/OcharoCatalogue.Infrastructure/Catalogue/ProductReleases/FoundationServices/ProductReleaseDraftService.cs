using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the product release a person may publish: of what is saved now, or an older one again.</summary>
public sealed class ProductReleaseDraftService(
    ICatalogueRepository repository,
    IProductReleaseRepository releases,
    CatalogueSettingsService settings)
{
    /// <summary>Builds a release of the saved products, collections and settings.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft> BuildAsync(CancellationToken ct)
    {
        var (current, settingsRevision, _) = await settings.GetWithRevisionAsync(ct);
        var products = (await repository.GetProductsAsync(new ProductCriteria(Status: ProductStatus.Active), ct))
            .Select(record => ReleasedProductMapper.ToPlaced(
                CatalogueJson.Read<ProductDocument>(record.Json),
                record.Revision,
                record.UpdatedAt))
            .OfType<PlacedProduct>()
            .ToArray();
        var released = products.Select(placed => placed.Product.Id).ToHashSet(StringComparer.Ordinal);
        var collections = (await repository.GetCollectionsAsync(ct))
            .Select(record => ReleasedCollectionMapper.ToPlaced(record, released.Contains))
            .OfType<PlacedCollection>();
        return ProductReleaseDraftMapper.ToDraft(
            ProductReleaseDraftMapper.ToFeed(current),
            settingsRevision,
            products,
            collections,
            ProductReleaseHolds.None);
    }

    /// <summary>Builds a release that shows an older one again, and holds what it shows otherwise than saved.</summary>
    /// <param name="id">The older release's id.</param>
    /// <param name="snapshot">What it shows.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft> BuildAgainAsync(
        Guid id,
        ProductReleaseSnapshot snapshot,
        CancellationToken ct)
    {
        var saved = await BuildAsync(ct);

        // One that does not say what it shows counts as another save of everything.
        var sources = await releases.FindSourcesAsync(id, ct) ?? UnknownSources(snapshot);

        // Only what the owner saw differ is held; a later save of anything else may still reach the public.
        var difference = ProductReleaseComparison.Compare(snapshot, saved.Snapshot);
        var isMoved = difference.Feed.Contains(ProductReleaseComparison.OrderField);
        var products = Differing(
            snapshot.Products.ToDictionary(product => product.Id, product => product.Revision),
            saved.Snapshot.Products.ToDictionary(product => product.Id, product => product.Revision));
        var collections = Differing(
            sources.ShownCollections.ToDictionary(shown => shown.Key, shown => SaveOf(shown.Value)),
            saved.Sources.ShownCollections.ToDictionary(shown => shown.Key, shown => SaveOf(shown.Value)));
        var held = new ProductReleaseHolds(
            isMoved ? products : products.Intersect(Ids(difference.Products), StringComparer.Ordinal).ToArray(),
            isMoved ? collections : collections.Intersect(Ids(difference.Collections), StringComparer.Ordinal).ToArray(),
            sources.ShownSettingsRevision != saved.Sources.ShownSettingsRevision
            && difference.Feed.Any(field => field != ProductReleaseComparison.OrderField));
        return new ProductReleaseDraft(snapshot, sources with { Held = held });
    }

    private static IEnumerable<string> Ids(ProductReleaseItemChanges changes)
    {
        return changes.Added.Concat(changes.Changed).Concat(changes.Removed).Select(change => change.Id);
    }

    private static ProductReleaseSources UnknownSources(ProductReleaseSnapshot snapshot)
    {
        var collections = snapshot.Collections
            .Select((collection, place) => (collection.Id, Source: new ReleasedCollectionSource(
                default,
                place,
                null,
                null,
                [])))
            .ToDictionary(
                collection => collection.Id,
                collection => collection.Source,
                StringComparer.Ordinal);
        return new ProductReleaseSources(collections, -1, ProductReleaseHolds.None);
    }

    private static (DateTimeOffset UpdatedAt, int? NamedRevision, DateTimeOffset? NamedAt) SaveOf(
        ReleasedCollectionSource source)
    {
        return (source.UpdatedAt, source.NamedRevision, source.NamedAt);
    }

    // Shown by one and not by the other counts too: that is what taking an item off, or putting it back, looks like.
    private static string[] Differing<T>(IReadOnlyDictionary<string, T> older, IReadOnlyDictionary<string, T> saved)
        where T : struct, IEquatable<T>
    {
        return older.Keys.Union(saved.Keys, StringComparer.Ordinal)
            .Where(id => !older.TryGetValue(id, out var before)
                || !saved.TryGetValue(id, out var now)
                || !before.Equals(now))
            .ToArray();
    }
}
