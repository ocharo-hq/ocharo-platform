using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents a product as the public may see it: approved copy, confirmed prices and active images.</summary>
/// <param name="Id">The product id.</param>
/// <param name="GarmentType">The garment family key.</param>
/// <param name="VariantCode">The variant code.</param>
/// <param name="Locales">The copy of each approved language; every other language is empty.</param>
/// <param name="Sizes">The offered sizes, in display order.</param>
/// <param name="Pricing">The confirmed prices; null when none may be shown.</param>
/// <param name="Images">The active images, in display order.</param>
/// <param name="Tags">The product's tags.</param>
/// <param name="Revision">The product revision it was read from.</param>
/// <param name="UpdatedAt">When that revision was saved.</param>
/// <param name="Availability">Whether it can be bought now, without counts.</param>
/// <param name="AvailableSizes">The sizes on hand.</param>
public sealed record ReleasedProduct(
    string Id,
    string GarmentType,
    string VariantCode,
    ProductLocales Locales,
    IReadOnlyList<string> Sizes,
    PublicPricing? Pricing,
    IReadOnlyList<ReleasedImage> Images,
    IReadOnlyList<string> Tags,
    int Revision,
    DateTimeOffset UpdatedAt,
    string Availability,
    IReadOnlyList<string> AvailableSizes);
