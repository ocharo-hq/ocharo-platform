using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;

/// <summary>Maps a stored release to its summary in a design's release list.</summary>
public static class ReleaseSummaries
{
    /// <summary>Maps <paramref name="record"/> to its summary.</summary>
    /// <param name="record">The release row; its document is not read.</param>
    /// <param name="isCurrent">Whether the public reader serves it now in its language.</param>
    /// <param name="isOutdated">Whether what it was prepared from was saved since.</param>
    public static CatalogueReleaseSummary ToSummary(
        CatalogueReleaseRecord record,
        bool isCurrent,
        bool isOutdated)
    {
        return new CatalogueReleaseSummary(
            record.Id,
            record.DesignId,
            record.DesignRevision,
            record.Slug,
            record.Locale,
            record.CreatedAtUtc,
            CataloguePerson.From(record.PreparedBySubject, record.PreparedByName),
            record.PublishedAtUtc,
            CataloguePerson.From(record.PublishedBySubject, record.PublishedByName),
            record.FirstPublishedAtUtc,
            CataloguePerson.From(record.FirstPublishedBySubject, record.FirstPublishedByName),
            record.WithdrawnAtUtc,
            CataloguePerson.From(record.WithdrawnBySubject, record.WithdrawnByName),
            isCurrent,
            isOutdated,
            record.ExcludedProductsJson is { } excluded ? CatalogueJson.Read<ExcludedProduct[]>(excluded) : null);
    }
}
