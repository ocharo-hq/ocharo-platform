namespace OcharoBrand.Infrastructure.Brand.Extensions;

/// <summary>Provides the cleaning every text an operator types goes through.</summary>
public static class BrandTextExtensions
{
    /// <summary>Trims a text; blank text reads as none.</summary>
    public static string? ToCleanText(this string? value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }
}
