namespace BrandWorkspace.Persistence.Foundation.Extensions;

/// <summary>Extends search text with the patterns PostgreSQL's <c>LIKE</c> and <c>ILIKE</c> match.</summary>
public static class LikePatternExtensions
{
    /// <summary>Gets the pattern that finds the text anywhere, for a condition with <c>ESCAPE '\'</c>.</summary>
    /// <param name="text">The text, whose own wildcards count as characters.</param>
    public static string ToContainsPattern(this string text) =>
        "%" + text.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_") + "%";
}
