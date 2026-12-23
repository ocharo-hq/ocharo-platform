using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;

/// <summary>Represents a product for a release that is being built, with its place.</summary>
/// <param name="Product">The product as the public may see it.</param>
/// <param name="SortOrder">Its place among the products.</param>
public sealed record PlacedProduct(ReleasedProduct Product, int SortOrder);
