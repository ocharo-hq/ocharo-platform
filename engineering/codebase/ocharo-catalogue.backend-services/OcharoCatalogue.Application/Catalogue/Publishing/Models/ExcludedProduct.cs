namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents a product a design names that its release leaves out.</summary>
/// <param name="Id">The product id.</param>
/// <param name="Reason">Why, one of <see cref="Core.Constants.ProductExclusionReasons"/>.</param>
public sealed record ExcludedProduct(string Id, string Reason);
