using OcharoCatalogue.Application.Catalogue.Core.Constants;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Extends a media hash with the SQL pattern that finds it inside a stored document.</summary>
internal static class MediaHashExtensions
{
    /// <summary>Maps a well-formed SHA-256 to a <c>LIKE</c> pattern; null for any other value.</summary>
    /// <param name="sha256">The media SHA-256.</param>
    public static string? ToDocumentPattern(this string sha256)
    {
        // Hex only, so no value carries a LIKE wildcard.
        return sha256.Length == CatalogueBounds.Sha256Length && sha256.All(char.IsAsciiHexDigit)
            ? $"%{sha256}%"
            : null;
    }
}
