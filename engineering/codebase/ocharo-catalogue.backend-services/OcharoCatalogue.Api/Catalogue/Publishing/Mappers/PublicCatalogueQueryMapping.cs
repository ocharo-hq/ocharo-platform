using OcharoCatalogue.Application.Catalogue.Publishing.Queries;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Mappers;

/// <summary>Maps public catalogue reads with their effective content language.</summary>
internal static class PublicCatalogueQueryMapping
{
    private const string DefaultLocale = "uz";

    internal static PublicCatalogueGetQuery ToFeedQuery(string? locale)
    {
        return new PublicCatalogueGetQuery { Locale = locale ?? DefaultLocale };
    }

    internal static EditionGetAllQuery ToEditionsQuery(string? locale)
    {
        return new EditionGetAllQuery { Locale = locale ?? DefaultLocale };
    }

    internal static EditionGetBySlugQuery ToEditionQuery(string slug, string? locale, Guid? release)
    {
        return new EditionGetBySlugQuery { Slug = slug, Locale = locale ?? DefaultLocale, ReleaseId = release };
    }
}
