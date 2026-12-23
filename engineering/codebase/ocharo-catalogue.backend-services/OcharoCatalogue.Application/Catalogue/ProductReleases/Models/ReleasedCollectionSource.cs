namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents the save a released collection was read from.</summary>
/// <param name="UpdatedAt">When it was saved.</param>
/// <param name="SortOrder">Its place among the collections.</param>
/// <param name="NamedRevision">The latest revision this build had saved then; null when it had saved none.</param>
/// <param name="NamedAt">When that revision was saved.</param>
/// <param name="HiddenProductIds">The products it listed that the release does not show in it.</param>
public sealed record ReleasedCollectionSource(
    DateTimeOffset UpdatedAt,
    int SortOrder,
    int? NamedRevision,
    DateTimeOffset? NamedAt,
    IReadOnlyList<string> HiddenProductIds);
