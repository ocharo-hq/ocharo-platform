namespace OcharoCatalogue.Application.Catalogue.Products.Models;

/// <summary>Represents how far a product was saved, and how far by this build.</summary>
/// <param name="ProductId">The product id.</param>
/// <param name="Revision">The latest revision.</param>
/// <param name="NamedRevision">The latest one a person or the host itself is recorded for; 0 when none is.</param>
public sealed record ProductSaves(string ProductId, int Revision, int NamedRevision);
