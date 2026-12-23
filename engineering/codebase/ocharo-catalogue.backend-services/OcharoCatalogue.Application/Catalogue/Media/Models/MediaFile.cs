namespace OcharoCatalogue.Application.Catalogue.Media.Models;

/// <summary>Represents an open read of a stored file's original bytes; the reader disposes them.</summary>
/// <param name="Sha256">The file's SHA-256.</param>
/// <param name="ContentType">The type recorded when the file was stored.</param>
/// <param name="Content">The bytes, seekable, from the start.</param>
public sealed record MediaFile(
    string Sha256,
    string ContentType,
    Stream Content);
