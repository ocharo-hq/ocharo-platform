using OcharoCatalogue.Application.Catalogue.ProductReleases.Constants;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

/// <summary>Maps what a person wrote on a product release to what the row keeps.</summary>
internal static class ProductReleaseTexts
{
    /// <summary>Maps a note or reason to its kept text; null when it is blank, too long or cannot be stored.</summary>
    /// <param name="text">What the person wrote.</param>
    public static string? ToKept(string? text)
    {
        var kept = text?.Trim();
        return string.IsNullOrEmpty(kept) || kept.Length > ProductReleaseLimits.MaximumTextLength || kept.Contains('\0')
            ? null
            : kept;
    }
}
