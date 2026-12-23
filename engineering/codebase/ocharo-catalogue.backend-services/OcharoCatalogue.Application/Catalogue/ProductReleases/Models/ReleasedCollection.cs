using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents a published collection as a product release holds it.</summary>
/// <param name="Id">The collection id.</param>
/// <param name="Names">Its names.</param>
/// <param name="Description">Its description; null when it has none.</param>
/// <param name="ProductIds">Its products in display order, those of the release only.</param>
public sealed record ReleasedCollection(
    string Id,
    CollectionNames Names,
    string? Description,
    IReadOnlyList<string> ProductIds);
