namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.Models;

/// <summary>Represents an image a workspace record names.</summary>
/// <param name="Path">The image's path under the record's folder.</param>
/// <param name="Role">What the image shows.</param>
public sealed record ImportImage(string Path, string Role);
