namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents a product release before it is stored.</summary>
/// <param name="Snapshot">What it shows.</param>
/// <param name="Sources">The saved state it is made beside.</param>
public sealed record ProductReleaseDraft(ProductReleaseSnapshot Snapshot, ProductReleaseSources Sources);
