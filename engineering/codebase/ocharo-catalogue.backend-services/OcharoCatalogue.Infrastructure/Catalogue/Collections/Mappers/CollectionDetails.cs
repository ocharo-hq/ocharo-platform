using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.Collections.Mappers;

/// <summary>Maps a stored collection, or the record of a deleted one, to what a member reads.</summary>
public static class CollectionDetails
{
    /// <summary>Maps <paramref name="record"/> to its detail.</summary>
    /// <param name="record">The collection row.</param>
    public static CollectionDetail ToDetail(CollectionRecord record)
    {
        var document = CatalogueJson.Read<CollectionDocument>(record.Json);
        return new CollectionDetail(
            document,
            ContentNames.From(document.Names),
            record.Revision,
            record.UpdatedAt,
            CataloguePerson.From(
                record.SavedBySubject,
                record.SavedByName,
                record.SavedByRevision,
                record.Revision));
    }

    /// <summary>Maps the record of a deletion to what a member reads.</summary>
    /// <param name="deletion">The deletion.</param>
    public static DeletedCollection ToDeleted(CollectionDeletionRecord deletion)
    {
        return new DeletedCollection(
            deletion.Id,
            deletion.CollectionId,
            ContentNames.From(CatalogueJson.Read<CollectionDocument>(deletion.Json).Names),
            deletion.Revision,
            deletion.DeletedAtUtc,
            CataloguePerson.From(deletion.DeletedBySubject, deletion.DeletedByName));
    }
}
