namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents the saves a product release shows, so a later save can be told.</summary>
/// <remarks>A released product carries its own revision.</remarks>
/// <param name="ShownCollections">The save behind each collection it shows, by the collection's id.</param>
/// <param name="ShownSettingsRevision">The settings revision it shows; 0 for the defaults.</param>
/// <param name="Held">What a person put back instead of the saved state.</param>
public sealed record ProductReleaseSources(
    IReadOnlyDictionary<string, ReleasedCollectionSource> ShownCollections,
    int ShownSettingsRevision,
    ProductReleaseHolds Held)
{
    /// <summary>Holds the sources of showing nothing, before the first release.</summary>
    public static readonly ProductReleaseSources None = new(
        new Dictionary<string, ReleasedCollectionSource>(),
        0,
        ProductReleaseHolds.None);
}
