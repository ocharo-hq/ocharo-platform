using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Extensions;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

/// <summary>Maps a product save to the line its revision history shows.</summary>
public static class ProductHistoryLines
{
    private const int MaximumLength = 200;

    /// <summary>Gets the history line of an edit: the fields that changed, or <c>Saved</c>.</summary>
    /// <param name="before">The document before the edit.</param>
    /// <param name="after">The document after the edit.</param>
    public static string Describe(ProductDocument before, ProductDocument after)
    {
        var changes = new List<string>();
        if (before.Status != after.Status)
        {
            changes.Add($"status {before.Status} → {after.Status}");
        }

        void Compare(bool same, string field)
        {
            if (!same)
            {
                changes.Add(field);
            }
        }

        Compare(before.GarmentType == after.GarmentType, "garment type");
        Compare(before.VariantCode == after.VariantCode, "variant");
        Compare(before.DesignId == after.DesignId, "design family");
        Compare(IsSameCopy(before.Locales, after.Locales), "copy");
        Compare(ProductInputNormalizer.SamePricing(before.Pricing, after.Pricing), "pricing");
        Compare(before.Sizes.SequenceEqual(after.Sizes), "sizes");
        Compare(before.MadeToOrder == after.MadeToOrder && IsSameStock(before.Stock, after.Stock), "stock");
        Compare(before.FabricCodes.SequenceEqual(after.FabricCodes), "fabric");
        Compare(before.DecorationCodes.SequenceEqual(after.DecorationCodes), "decoration");
        Compare(before.Media.SequenceEqual(after.Media), "images");
        Compare(before.Issues.SequenceEqual(after.Issues), "review notes");
        Compare(before.Tags.SequenceEqual(after.Tags), "tags");
        Compare(before.Notes == after.Notes, "notes");
        Compare(before.SortOrder == after.SortOrder, "order");
        return changes.Count == 0 ? "Saved" : "Edited " + string.Join(", ", changes);
    }

    /// <summary>
    /// Gets the requested history line, cut to 200 characters, or <paramref name="fallback"/> when none.
    /// </summary>
    /// <remarks>A line holding a NUL fails as invalid: the store cannot keep it.</remarks>
    /// <param name="requested">The line the caller sent.</param>
    /// <param name="fallback">The line derived from the save.</param>
    public static string Summary(string? requested, string fallback)
    {
        if (requested?.Contains('\0') == true)
        {
            throw CatalogueErrors.Invalid("The change summary has a character that cannot be saved.").ToException();
        }

        var line = requested?.Trim().CutTo(MaximumLength);
        return string.IsNullOrWhiteSpace(line) ? fallback : line;
    }

    // By content: the locales record compares its dictionary of additional languages by reference.
    private static bool IsSameCopy(ProductLocales before, ProductLocales after)
    {
        return CatalogueLocales.All.All(code => before.For(code) == after.For(code));
    }

    private static bool IsSameStock(IReadOnlyDictionary<string, int>? before, IReadOnlyDictionary<string, int>? after)
    {
        if (before is null || after is null)
        {
            return before is null && after is null;
        }

        return before.Count == after.Count
            && before.All(entry => after.TryGetValue(entry.Key, out var pieces) && pieces == entry.Value);
    }
}
