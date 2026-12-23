using System.Text.RegularExpressions;

namespace OcharoCatalogue.Application.Catalogue.Core.Constants;

/// <summary>Holds the one slug rule of catalogue ids, keys and addresses.</summary>
public static partial class CatalogueSlug
{
    /// <summary>Holds the pattern for lowercase letters and digits in words joined by single hyphens.</summary>
    public const string Pattern = @"^[a-z0-9]+(?:-[a-z0-9]+)*\z";

    /// <summary>Tells whether <paramref name="value"/> is a slug; its length is bounded apart.</summary>
    /// <param name="value">The id, key or address.</param>
    public static bool IsValid(string value)
    {
        return Slug().IsMatch(value);
    }

    [GeneratedRegex(Pattern)]
    private static partial Regex Slug();
}
