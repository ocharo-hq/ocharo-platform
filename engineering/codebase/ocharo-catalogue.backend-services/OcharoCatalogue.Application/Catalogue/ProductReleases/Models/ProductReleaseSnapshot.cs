using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents all a product release shows, in every language; it never changes once published.</summary>
/// <remarks>It holds public facts only: no note, open question, stock count or draft text reaches it.</remarks>
/// <param name="Brand">The brand name.</param>
/// <param name="Currency">The currency of every price.</param>
/// <param name="PriceNote">The note shown beside prices; null when there is none.</param>
/// <param name="GarmentTypes">The garment families.</param>
/// <param name="Collections">The published collections, in display order.</param>
/// <param name="Products">The products public in at least one language, in display order.</param>
public sealed record ProductReleaseSnapshot(
    string Brand,
    string Currency,
    string? PriceNote,
    IReadOnlyList<GarmentTypeDefinition> GarmentTypes,
    IReadOnlyList<ReleasedCollection> Collections,
    IReadOnlyList<ReleasedProduct> Products);
