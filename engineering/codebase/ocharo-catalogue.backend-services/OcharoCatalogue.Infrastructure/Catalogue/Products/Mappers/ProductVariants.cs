using System.Globalization;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

/// <summary>Maps the taken product ids to a garment family's next free variant code.</summary>
public static class ProductVariants
{
    // A longer number is a date or a code of the operator's own, not a place in the sequence.
    private const int MaximumDigits = 4;

    /// <summary>Gets the variant after the highest <c>{garmentType}-vNN</c> id, such as <c>v03</c>.</summary>
    /// <param name="ids">Every product id, since a product moved to another family keeps its id.</param>
    /// <param name="garmentType">The garment family key.</param>
    public static string Next(IEnumerable<string> ids, string garmentType)
    {
        var prefix = $"{garmentType}-v";
        var highest = ids
            .Where(id => id.StartsWith(prefix, StringComparison.Ordinal))
            .Select(id => id[prefix.Length..])
            .Where(number => number.Length is > 0 and <= MaximumDigits && number.All(char.IsAsciiDigit))
            .Select(number => int.Parse(number, CultureInfo.InvariantCulture))
            .DefaultIfEmpty(0)
            .Max();
        return $"v{highest + 1:00}";
    }
}
