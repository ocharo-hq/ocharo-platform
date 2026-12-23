using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

/// <summary>Maps the parts of a release to one draft, each list in display order.</summary>
public static class ProductReleaseDraftMapper
{
    /// <summary>Maps the settings to a release that shows no product yet.</summary>
    /// <param name="settings">The catalogue settings.</param>
    public static ProductReleaseSnapshot ToFeed(CatalogueSettings settings)
    {
        return new ProductReleaseSnapshot(
            settings.BrandName,
            settings.Currency,
            settings.PriceNote,
            settings.GarmentTypes,
            [],
            []);
    }

    /// <summary>Maps the parts to a draft; two items with the same place follow by id.</summary>
    /// <param name="feed">The brand, price note and garment types; its products and collections are left out.</param>
    /// <param name="settingsRevision">The settings revision <paramref name="feed"/> was read from.</param>
    /// <param name="products">The products.</param>
    /// <param name="collections">The collections.</param>
    /// <param name="held">What a person put back instead of the saved state.</param>
    public static ProductReleaseDraft ToDraft(
        ProductReleaseSnapshot feed,
        int settingsRevision,
        IEnumerable<PlacedProduct> products,
        IEnumerable<PlacedCollection> collections,
        ProductReleaseHolds held)
    {
        var ordered = collections
            .OrderBy(placed => placed.Source.SortOrder)
            .ThenBy(placed => placed.Collection.Id, StringComparer.Ordinal)
            .ToArray();
        var snapshot = feed with
        {
            Collections = ordered.Select(placed => placed.Collection).ToArray(),
            Products = products
                .OrderBy(placed => placed.SortOrder)
                .ThenBy(placed => placed.Product.GarmentType, StringComparer.Ordinal)
                .ThenBy(placed => placed.Product.Id, StringComparer.Ordinal)
                .Select(placed => placed.Product)
                .ToArray(),
        };
        var sources = new ProductReleaseSources(
            ordered.ToDictionary(
                placed => placed.Collection.Id,
                placed => placed.Source,
                StringComparer.Ordinal),
            settingsRevision,
            held);
        return new ProductReleaseDraft(snapshot, sources);
    }
}
