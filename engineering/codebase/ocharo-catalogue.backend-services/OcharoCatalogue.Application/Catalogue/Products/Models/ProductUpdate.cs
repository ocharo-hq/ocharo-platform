using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Application.Catalogue.Products.Models;

/// <summary>Represents one product's update within a range written all or nothing.</summary>
/// <param name="Record">The new product row.</param>
/// <param name="ExpectedRevision">The revision the caller edited.</param>
/// <param name="Summary">The history line of the new revision.</param>
public sealed record ProductUpdate(
    ProductRecord Record,
    int ExpectedRevision,
    string Summary);
