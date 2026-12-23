using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;

/// <summary>Represents a collection for a release that is being built, with the save it was read from.</summary>
/// <param name="Collection">The collection as the public may see it.</param>
/// <param name="Source">The save it was read from.</param>
public sealed record PlacedCollection(ReleasedCollection Collection, ReleasedCollectionSource Source);
