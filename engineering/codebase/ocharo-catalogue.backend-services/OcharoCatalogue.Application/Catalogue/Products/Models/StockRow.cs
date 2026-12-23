namespace OcharoCatalogue.Application.Catalogue.Products.Models;

/// <summary>Represents one row of the stock sheet.</summary>
/// <remarks><paramref name="Names"/> holds the name in every content language that has one, by its code.</remarks>
public sealed record StockRow(
    string Id,
    string GarmentType,
    string Status,
    int Revision,
    string? NameUz,
    string? NameRu,
    string? NameEn,
    IReadOnlyDictionary<string, string> Names,
    string? PreviewUrl,
    IReadOnlyList<string> Sizes,
    IReadOnlyDictionary<string, int>? Stock,
    bool MadeToOrder,
    string Availability);
