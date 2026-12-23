using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Services;

/// <summary>Defines where a release's PDFs and page PNGs are kept: WoD Files, or the database without it.</summary>
public interface IReleaseAssetStore
{
    /// <summary>Stores a prepared release's artifacts once per SHA-256, for its transaction to record.</summary>
    /// <param name="artifacts">The release's artifacts.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<ReleaseAssetStorage> StoreAsync(IReadOnlyList<ReleaseArtifact> artifacts, CancellationToken ct);

    /// <summary>Links an artifact kept in Files, saved under its name; null while the database holds it.</summary>
    /// <remarks>The link is valid for at most <see cref="MediaContent.LinkLifetime"/>.</remarks>
    /// <param name="sha256">The artifact's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<Uri?> LinkAsync(string sha256, CancellationToken ct);

    /// <summary>Links the web preview of a page image kept in Files; null while the database holds it.</summary>
    /// <remarks>The link is valid for at most <see cref="MediaContent.LinkLifetime"/>.</remarks>
    /// <param name="sha256">The page image's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<Uri?> LinkPreviewAsync(string sha256, CancellationToken ct);

    /// <summary>Checks that artifacts can still be served, a few at a time, and answers each by its SHA-256.</summary>
    /// <param name="hashes">The SHA-256 of each artifact.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct);
}
