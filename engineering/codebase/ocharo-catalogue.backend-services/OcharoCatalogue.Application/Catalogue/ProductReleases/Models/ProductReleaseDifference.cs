namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents how the next product release differs from the live one.</summary>
/// <param name="Products">What happens to products.</param>
/// <param name="Collections">What happens to collections.</param>
/// <param name="Feed">What else reads differently, such as <c>priceNote</c>.</param>
/// <param name="Removals">What leaves the public site, named for the person who has to allow it.</param>
public sealed record ProductReleaseDifference(
    ProductReleaseItemChanges Products,
    ProductReleaseItemChanges Collections,
    IReadOnlyList<string> Feed,
    IReadOnlyList<string> Removals)
{
    /// <summary>Gets how many products, collections and other parts of the feed the publish changes.</summary>
    public int ChangeCount =>
        Feed.Count + new[] { Products, Collections }.Sum(items =>
            items.Added.Count + items.Changed.Count + items.Removed.Count);

    /// <summary>Gets whether a reader of the feed would notice the publish.</summary>
    public bool HasChanges => ChangeCount > 0;
}
