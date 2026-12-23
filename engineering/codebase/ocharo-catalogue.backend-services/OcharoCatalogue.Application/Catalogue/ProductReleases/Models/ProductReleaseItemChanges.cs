namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a publish does to the products, or the collections, of the public feed.</summary>
/// <param name="Added">The ones the feed does not show yet.</param>
/// <param name="Changed">The ones it shows differently, a language gained or lost included.</param>
/// <param name="Removed">The ones it shows no longer.</param>
public sealed record ProductReleaseItemChanges(
    IReadOnlyList<ProductReleaseChange> Added,
    IReadOnlyList<ProductReleaseChange> Changed,
    IReadOnlyList<ProductReleaseChange> Removed);
