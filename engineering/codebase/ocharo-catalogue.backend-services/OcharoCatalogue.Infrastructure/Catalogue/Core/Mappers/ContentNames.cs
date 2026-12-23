using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Core.Mappers;

/// <summary>Maps an item's names to the one shape every list row carries: language code to name.</summary>
public static class ContentNames
{
    /// <summary>Maps a product's copy to its names; a language without a name is left out.</summary>
    /// <param name="locales">The product's copy.</param>
    public static IReadOnlyDictionary<string, string> From(ProductLocales locales)
    {
        return Named(CatalogueLocales.All.Select(code => (code, locales.For(code).Name)));
    }

    /// <summary>Maps a collection's names; a language without one is left out, never filled from another.</summary>
    /// <param name="names">The collection's names.</param>
    public static IReadOnlyDictionary<string, string> From(CollectionNames names)
    {
        return Named([("uz", names.Uz), ("ru", names.Ru), ("en", names.En)]);
    }

    private static Dictionary<string, string> Named(IEnumerable<(string Code, string? Name)> names)
    {
        return names
            .Where(entry => !string.IsNullOrWhiteSpace(entry.Name))
            .ToDictionary(
                entry => entry.Code,
                entry => entry.Name!,
                StringComparer.Ordinal);
    }
}
