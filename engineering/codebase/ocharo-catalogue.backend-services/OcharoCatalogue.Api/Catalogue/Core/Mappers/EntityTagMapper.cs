using Microsoft.Net.Http.Headers;

namespace OcharoCatalogue.Api.Catalogue.Core.Mappers;

/// <summary>Maps a stored file's SHA-256 to the entity tag its responses carry.</summary>
internal static class EntityTagMapper
{
    /// <summary>Maps <paramref name="sha256"/> to a strong entity tag, a preview's apart from the original's.</summary>
    /// <param name="sha256">The stored file's SHA-256.</param>
    /// <param name="preview">Whether the response is the web preview.</param>
    public static EntityTagHeaderValue ToEntityTag(string sha256, bool preview = false)
    {
        return new EntityTagHeaderValue($"\"{sha256}{(preview ? "-p" : "")}\"");
    }
}
