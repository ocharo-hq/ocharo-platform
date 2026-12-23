namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a person put back although it is hidden as saved; only a publish hides it.</summary>
/// <param name="ProductIds">The products.</param>
/// <param name="CollectionIds">The collections.</param>
public sealed record ProductReleaseHolds(IReadOnlyList<string> ProductIds, IReadOnlyList<string> CollectionIds);
