namespace OcharoCatalogue.Application.Catalogue.Products.Models;

/// <summary>Represents the product columns a read is narrowed by; a null one narrows nothing.</summary>
/// <param name="GarmentType">The garment family key.</param>
/// <param name="Status">The lifecycle status.</param>
/// <param name="Ids">The product ids; an empty list matches no product.</param>
public sealed record ProductCriteria(
    string? GarmentType = null,
    string? Status = null,
    IReadOnlyCollection<string>? Ids = null);
