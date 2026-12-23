namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents an open read of an artifact the database holds; the reader disposes it.</summary>
/// <param name="Sha256">The artifact's SHA-256.</param>
/// <param name="ContentType"><c>application/pdf</c> or <c>image/png</c>.</param>
/// <param name="Content">Its bytes, seekable and read in pieces, so they never stand in memory whole.</param>
public sealed record ReleaseAssetContent(
    string Sha256,
    string ContentType,
    Stream Content);
