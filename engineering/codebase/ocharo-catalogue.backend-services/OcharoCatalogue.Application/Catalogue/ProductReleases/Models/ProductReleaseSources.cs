namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents the saved state a product release was made beside, so a later save can be told.</summary>
/// <param name="Products">Each product's revision, by its id.</param>
/// <param name="Collections">When each collection was saved, by its id.</param>
/// <param name="SettingsRevision">The settings' revision; 0 until first saved.</param>
public sealed record ProductReleaseSources(
    IReadOnlyDictionary<string, int> Products,
    IReadOnlyDictionary<string, DateTimeOffset> Collections,
    int SettingsRevision);
