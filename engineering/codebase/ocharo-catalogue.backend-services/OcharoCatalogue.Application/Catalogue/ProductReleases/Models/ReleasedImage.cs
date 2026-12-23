namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents one image a released product shows.</summary>
/// <param name="Role">What the image shows, such as <c>cutout</c>.</param>
/// <param name="Sha256">The SHA-256 of its bytes, which addresses it.</param>
/// <param name="Width">Its width in pixels; null when unknown.</param>
/// <param name="Height">Its height in pixels; null when unknown.</param>
/// <param name="Alt">Its own alt text; null when each language words one from the product's name.</param>
/// <param name="Group">The image group a catalogue page selects it by.</param>
public sealed record ReleasedImage(
    string Role,
    string Sha256,
    int? Width,
    int? Height,
    string? Alt,
    string Group);
