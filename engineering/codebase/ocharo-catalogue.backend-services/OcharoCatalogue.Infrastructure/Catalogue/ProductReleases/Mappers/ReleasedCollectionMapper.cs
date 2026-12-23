using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

/// <summary>Maps a stored collection to what a release shows of it.</summary>
public static class ReleasedCollectionMapper
{
    /// <summary>Maps <paramref name="record"/> to its public part; null when it is not published.</summary>
    /// <param name="record">The collection row.</param>
    /// <param name="isShown">Tells whether the release shows a product in this collection.</param>
    public static PlacedCollection? ToPlaced(CollectionRecord record, Func<string, bool> isShown)
    {
        var document = CatalogueJson.Read<CollectionDocument>(record.Json);
        if (!document.IsPublished)
        {
            return null;
        }

        var products = document.ProductIds.ToLookup(isShown);
        return new PlacedCollection(
            new ReleasedCollection(
                document.Id,
                document.Names,
                document.Description,
                products[true].ToArray()),
            new ReleasedCollectionSource(
                record.UpdatedAt,
                document.SortOrder,
                record.SavedByRevision,
                record.SavedByAtUtc,
                products[false].ToArray()));
    }
}
