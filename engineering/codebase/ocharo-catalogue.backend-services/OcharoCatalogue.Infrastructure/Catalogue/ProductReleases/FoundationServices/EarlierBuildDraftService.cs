using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the release the host may make: the live one with what earlier builds alone saved.</summary>
/// <remarks>The rule and its reasons are in <c>ProductReleases.md</c>.</remarks>
public sealed class EarlierBuildDraftService(ICatalogueRepository repository, IProductReleaseRepository releases)
{
    /// <summary>Builds the release; null when it would show the public nothing new.</summary>
    /// <param name="live">The live release; null before the first one.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft?> FindAsync(LatestProductRelease? live, CancellationToken ct)
    {
        var sources = live is null
            ? ProductReleaseSources.None
            : await releases.FindSourcesAsync(live.Release.Id, ct);
        if (sources is null)
        {
            return null;
        }

        var shown = live?.Snapshot ?? ProductReleaseDraftMapper.ToFeed(CatalogueSettings.Default());
        var saved = await SavedProductsAsync(shown, sources.Held, ct);
        var placed = await ShownProductsAsync(shown, saved.Count > 0, ct);
        var (feed, settingsRevision) = await FeedAsync(
            shown,
            sources,
            Merged(placed, saved),
            ct);

        // A product whose garment type the feed does not name would reach the public under a bare key.
        var offered = feed.GarmentTypes.Select(garment => garment.Key).ToHashSet(StringComparer.Ordinal);
        var products = Merged(
            placed,
            saved.Where(product => product.Value is not { } next || offered.Contains(next.Product.GarmentType)));
        var collections = await CollectionsAsync(
            shown,
            sources,
            products.Keys.ToHashSet(StringComparer.Ordinal),
            ct);
        var draft = ProductReleaseDraftMapper.ToDraft(
            feed,
            settingsRevision,
            products.Values,
            collections,
            sources.Held);
        return ProductReleaseComparison.Compare(live?.Snapshot, draft.Snapshot).HasChanges ? draft : null;
    }

    // Null for a product that is not public any more.
    private async Task<IReadOnlyDictionary<string, PlacedProduct?>> SavedProductsAsync(
        ProductReleaseSnapshot shown,
        ProductReleaseHolds held,
        CancellationToken ct)
    {
        var revisions = shown.Products.ToDictionary(
            product => product.Id,
            product => product.Revision,
            StringComparer.Ordinal);
        var wanted = (await repository.GetProductSavesAsync(ct))
            .Where(saves => !held.ProductIds.Contains(saves.ProductId, StringComparer.Ordinal)
                && EarlierBuildSavePolicy.IsSavedByEarlierBuilds(
                    saves,
                    revisions.GetValueOrDefault(saves.ProductId)))
            .ToDictionary(
                saves => saves.ProductId,
                saves => saves.Revision,
                StringComparer.Ordinal);
        if (wanted.Count == 0)
        {
            return new Dictionary<string, PlacedProduct?>();
        }

        // The revision that was judged, never the product's row: a person may save that one meanwhile.
        var saved = await repository.GetProductRevisionsAsync(wanted, ct);
        var before = (await repository.GetProductRevisionsAsync(
                revisions.Where(product => wanted.ContainsKey(product.Key)).ToDictionary(),
                ct))
            .ToDictionary(revision => revision.ProductId, ToDocument, StringComparer.Ordinal);
        var named = (await repository.GetNamedProductRevisionsAsync(before.Keys.ToArray(), ct))
            .ToLookup(revision => revision.ProductId, ToDocument, StringComparer.Ordinal);
        var taken = new Dictionary<string, PlacedProduct?>(StringComparer.Ordinal);
        foreach (var revision in saved)
        {
            var document = ToDocument(revision);
            if (!before.TryGetValue(revision.ProductId, out var released)
                || !NamedFactPolicy.IsNewlyShown(
                    released,
                    document,
                    named[revision.ProductId]))
            {
                taken[revision.ProductId] = ReleasedProductMapper.ToPlaced(
                    document,
                    revision.Revision,
                    revision.SavedAt);
            }
        }

        return taken;
    }

    private async Task<IReadOnlyDictionary<string, PlacedProduct>> ShownProductsAsync(
        ProductReleaseSnapshot shown,
        bool isMerged,
        CancellationToken ct)
    {
        // The list keeps its order; only a product that joins or moves needs the others' own places.
        var places = isMerged
            ? (await repository.GetProductRevisionsAsync(
                    shown.Products.ToDictionary(product => product.Id, product => product.Revision),
                    ct))
                .ToDictionary(revision => revision.ProductId, revision => ToDocument(revision).SortOrder)
            : shown.Products.Select((product, place) => (product.Id, place)).ToDictionary();
        return shown.Products.ToDictionary(
            product => product.Id,
            product => new PlacedProduct(product, places.GetValueOrDefault(product.Id)),
            StringComparer.Ordinal);
    }

    private static Dictionary<string, PlacedProduct> Merged(
        IReadOnlyDictionary<string, PlacedProduct> shown,
        IEnumerable<KeyValuePair<string, PlacedProduct?>> saved)
    {
        var merged = shown.ToDictionary(StringComparer.Ordinal);
        foreach (var (id, next) in saved)
        {
            if (next is null)
            {
                merged.Remove(id);
            }
            else
            {
                merged[id] = next;
            }
        }

        return merged;
    }

    private async Task<(ProductReleaseSnapshot Feed, int SettingsRevision)> FeedAsync(
        ProductReleaseSnapshot shown,
        ProductReleaseSources sources,
        IReadOnlyDictionary<string, PlacedProduct> products,
        CancellationToken ct)
    {
        if (sources.Held.IsSettingsHeld
            || await repository.FindSettingsAsync(ct) is not { } record
            || !EarlierBuildSavePolicy.IsSavedByEarlierBuilds(record, sources.ShownSettingsRevision))
        {
            return (shown, sources.ShownSettingsRevision);
        }

        // Settings without the garment type of a product that stays as it is wait with it.
        var feed = ProductReleaseDraftMapper.ToFeed(CatalogueJson.Read<CatalogueSettings>(record.Json));
        var offered = feed.GarmentTypes.Select(garment => garment.Key).ToHashSet(StringComparer.Ordinal);
        return products.Values.All(placed => offered.Contains(placed.Product.GarmentType))
            ? (feed, record.Revision)
            : (shown, sources.ShownSettingsRevision);
    }

    private async Task<IReadOnlyList<PlacedCollection>> CollectionsAsync(
        ProductReleaseSnapshot shown,
        ProductReleaseSources sources,
        IReadOnlySet<string> products,
        CancellationToken ct)
    {
        // Rows before deletions: a person's deletion in between is then found, never taken for an earlier build's.
        var rows = await repository.GetCollectionsAsync(ct);
        var stored = rows.Select(row => row.Id).ToHashSet(StringComparer.Ordinal);
        var gone = shown.Collections.Where(collection => !stored.Contains(collection.Id)).ToArray();
        var deletions = gone.Length == 0 ? [] : await repository.GetCollectionDeletionsAsync(ct);
        var removed = gone
            .Where(collection => !IsHeld(collection.Id) && !deletions.Any(deletion =>
                deletion.CollectionId == collection.Id
                && deletion.SavedAt >= sources.ShownCollections[collection.Id].UpdatedAt))
            .Select(collection => collection.Id);
        var taken = rows
            .Where(row => !IsHeld(row.Id)
                && EarlierBuildSavePolicy.IsSavedByEarlierBuilds(
                    row,
                    sources.ShownCollections.GetValueOrDefault(row.Id)))
            .ToArray();
        var replaced = taken.Select(row => row.Id).Concat(removed).ToHashSet(StringComparer.Ordinal);
        return
        [
            .. shown.Collections
                .Where(collection => !replaced.Contains(collection.Id))
                .Select(collection => new PlacedCollection(
                    collection with { ProductIds = collection.ProductIds.Where(products.Contains).ToArray() },
                    sources.ShownCollections[collection.Id])),
            .. taken
                .Select(row => ReleasedCollectionMapper.ToPlaced(
                    row,
                    productId => products.Contains(productId) && !IsHidden(row, productId)))
                .OfType<PlacedCollection>(),
        ];

        bool IsHeld(string id) => sources.Held.CollectionIds.Contains(id, StringComparer.Ordinal);

        // Listed by a person while the public could not see it, so no owner reviewed it in this collection.
        bool IsHidden(CollectionRecord row, string productId) => row.SavedByRevision is not null
            && sources.ShownCollections[row.Id].HiddenProductIds.Contains(productId, StringComparer.Ordinal);
    }

    private static ProductDocument ToDocument(ProductRevisionRecord revision)
    {
        return CatalogueJson.Read<ProductDocument>(revision.Json);
    }
}
