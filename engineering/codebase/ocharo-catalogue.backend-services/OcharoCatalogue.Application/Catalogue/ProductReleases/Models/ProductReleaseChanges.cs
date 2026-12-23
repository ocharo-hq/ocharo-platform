namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a product release would change on the public site.</summary>
/// <param name="Fingerprint">What the publish names, so it publishes exactly what was reviewed here.</param>
/// <param name="LiveRelease">The release the feed serves now; null when none is live.</param>
/// <param name="ProductCount">How many products the next release would hold.</param>
/// <param name="CollectionCount">How many collections the next release would hold.</param>
/// <param name="HasChanges">Whether a reader of the feed would notice; without it a publish is refused.</param>
/// <param name="Products">What happens to products.</param>
/// <param name="Collections">What happens to collections.</param>
/// <param name="Feed">What else reads differently, such as <c>priceNote</c>.</param>
/// <param name="Removals">What leaves the public site; when any does, the publish has to allow it.</param>
public sealed record ProductReleaseChanges(
    string Fingerprint,
    ProductReleaseSummary? LiveRelease,
    int ProductCount,
    int CollectionCount,
    bool HasChanges,
    ProductReleaseItemChanges Products,
    ProductReleaseItemChanges Collections,
    IReadOnlyList<string> Feed,
    IReadOnlyList<string> Removals);
