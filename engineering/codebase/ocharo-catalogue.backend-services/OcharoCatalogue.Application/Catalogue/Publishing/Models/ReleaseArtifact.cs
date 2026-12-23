namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents one checked artifact of a prepared release.</summary>
/// <remarks>Files keeps the name of the first release with these bytes.</remarks>
/// <param name="Sha256">The SHA-256 of its bytes, which addresses it.</param>
/// <param name="ContentType"><c>application/pdf</c> or <c>image/png</c>.</param>
/// <param name="FileName">The name a download saves it under.</param>
/// <param name="OpenRead">Opens its bytes from the start, seekable; the caller disposes the stream.</param>
public sealed record ReleaseArtifact(
    string Sha256,
    string ContentType,
    string FileName,
    Func<Stream> OpenRead);
