namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents the newest product release: what the feed serves, or whose withdrawal emptied it.</summary>
/// <param name="Release">The release; live unless it was withdrawn.</param>
/// <param name="Snapshot">What it holds.</param>
public sealed record LatestProductRelease(ProductReleaseSummary Release, ProductReleaseSnapshot Snapshot);
