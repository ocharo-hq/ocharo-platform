using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

/// <summary>Maps a product release to the public feed of one language.</summary>
public static class PublicCatalogueMapper
{
    /// <summary>Maps the newest release to its feed; a withdrawn one shows no product and no collection.</summary>
    /// <param name="latest">The newest release.</param>
    /// <param name="locale">The feed's language.</param>
    public static PublicCatalogue ToFeed(LatestProductRelease latest, string locale)
    {
        var (release, snapshot) = latest;
        if (!release.IsLive)
        {
            snapshot = snapshot with { Products = [], Collections = [] };
        }

        var garments = snapshot.GarmentTypes.ToDictionary(garment => garment.Key);
        var products = snapshot.Products
            .Where(product => ReleasedProductMapper.IsPublic(product, locale))
            .Select(product => PublicProductMapper.ToPublic(
                product,
                locale,
                garments))
            .ToList();
        var shown = products.Select(product => product.Id).ToHashSet(StringComparer.Ordinal);
        var collections = snapshot.Collections
            .Select(collection => new PublicCollection(
                collection.Id,
                collection.Names.For(locale),
                collection.Names,
                collection.Description,
                collection.ProductIds.Where(shown.Contains).ToList()))
            .ToList();
        return new PublicCatalogue(
            snapshot.Brand,
            snapshot.Currency,
            locale,
            release.WithdrawnAtUtc ?? release.PublishedAtUtc,
            new PublicProductRelease(release.Id, release.PublishedAtUtc, release.WithdrawnAtUtc is not null),
            snapshot.PriceNote,
            snapshot.GarmentTypes,
            collections,
            products);
    }
}
