namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents a product release with what it shows.</summary>
/// <param name="Release">Who published it, when and why.</param>
/// <param name="Snapshot">What it shows; null once it was deleted.</param>
public sealed record ProductReleaseDetail(ProductReleaseSummary Release, ProductReleaseSnapshot? Snapshot);
