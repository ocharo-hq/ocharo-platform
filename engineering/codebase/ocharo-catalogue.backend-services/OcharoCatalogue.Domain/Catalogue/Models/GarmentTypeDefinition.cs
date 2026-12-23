namespace OcharoCatalogue.Domain.Catalogue.Models;

/// <summary>A garment family with its names in the three catalogue languages.</summary>
public sealed record GarmentTypeDefinition(string Key, string Uz, string Ru, string En)
{
    /// <summary>Returns the name for a locale, falling back to Uzbek.</summary>
    public string For(string? locale) => locale switch
    {
        "ru" when !string.IsNullOrWhiteSpace(Ru) => Ru,
        "en" when !string.IsNullOrWhiteSpace(En) => En,
        _ => Uz,
    };
}
