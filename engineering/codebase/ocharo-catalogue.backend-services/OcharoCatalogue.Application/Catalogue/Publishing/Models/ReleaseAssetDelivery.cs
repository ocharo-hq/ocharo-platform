namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents a release artifact to serve: its stored bytes, or a short-lived WoD Files link.</summary>
/// <param name="FileName">The name a download saves it under.</param>
/// <param name="Sha256">The SHA-256 of the artifact, a preview's too.</param>
/// <param name="ContentType">The type the bytes carry.</param>
/// <param name="Content">The bytes, seekable; none for a Files link. The reader disposes them.</param>
/// <param name="Location">The Files link; none for stored bytes.</param>
public sealed record ReleaseAssetDelivery(
    string FileName,
    string Sha256,
    string ContentType,
    Stream? Content,
    Uri? Location);
