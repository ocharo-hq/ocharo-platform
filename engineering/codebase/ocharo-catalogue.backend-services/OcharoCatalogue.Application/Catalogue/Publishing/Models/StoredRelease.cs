using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents a release row read for a list.</summary>
/// <param name="Record">The row without its document, which stays empty.</param>
/// <param name="IsCurrent">Whether the public reader serves it now in its language.</param>
public sealed record StoredRelease(CatalogueReleaseRecord Record, bool IsCurrent);
