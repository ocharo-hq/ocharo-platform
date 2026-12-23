namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a person put back although saved otherwise; only a publish changes it again.</summary>
/// <param name="ProductIds">The products, shown or taken off.</param>
/// <param name="CollectionIds">The collections, shown or taken off.</param>
/// <param name="IsSettingsHeld">Whether the brand, price note and garment types are held too.</param>
public sealed record ProductReleaseHolds(
    IReadOnlyList<string> ProductIds,
    IReadOnlyList<string> CollectionIds,
    bool IsSettingsHeld)
{
    /// <summary>Holds nothing, as a release of the saved products does.</summary>
    public static readonly ProductReleaseHolds None = new([], [], false);
}
