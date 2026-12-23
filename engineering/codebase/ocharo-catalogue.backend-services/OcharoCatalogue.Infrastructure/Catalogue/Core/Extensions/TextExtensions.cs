using System.Globalization;

namespace OcharoCatalogue.Infrastructure.Catalogue.Core.Extensions;

/// <summary>Extends text with keeping it within a length the way a person reads it.</summary>
public static class TextExtensions
{
    /// <summary>Cuts text to at most <paramref name="maximum"/> units, never inside a character or an emoji.</summary>
    /// <param name="text">The text.</param>
    /// <param name="maximum">The most UTF-16 units kept.</param>
    public static string CutTo(this string text, int maximum)
    {
        if (text.Length <= maximum)
        {
            return text;
        }

        var kept = 0;
        while (kept + StringInfo.GetNextTextElementLength(text, kept) is var next && next <= maximum)
        {
            kept = next;
        }

        return text[..kept];
    }
}
