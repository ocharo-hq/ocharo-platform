using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;

/// <summary>Maps a product approved for a language to the public view the feed and catalogue releases carry.</summary>
public static class PublicProductMapper
{
    /// <summary>Maps <paramref name="document"/> to its public view in <paramref name="locale"/>.</summary>
    /// <param name="document">The product document.</param>
    /// <param name="revision">The product's revision.</param>
    /// <param name="updatedAt">When the revision was saved.</param>
    /// <param name="locale">The view's language.</param>
    /// <param name="garments">The garment families by key.</param>
    public static PublicProduct ToPublic(
        ProductDocument document,
        int revision,
        DateTimeOffset updatedAt,
        string locale,
        IReadOnlyDictionary<string, GarmentTypeDefinition> garments)
    {
        if (!ProductPublicationEligibility.Eligible(document, locale))
        {
            throw CatalogueErrors.Invalid("Product is not approved for this catalogue language.").ToException();
        }

        var released = ReleasedProductMapper.ToReleased(
            document,
            revision,
            updatedAt);
        return ToPublic(
            released,
            locale,
            garments);
    }

    /// <summary>Maps a released product to its public view in a language it is public in.</summary>
    /// <param name="product">The released product.</param>
    /// <param name="locale">The view's language.</param>
    /// <param name="garments">The garment families by key.</param>
    public static PublicProduct ToPublic(
        ReleasedProduct product,
        string locale,
        IReadOnlyDictionary<string, GarmentTypeDefinition> garments)
    {
        var copy = product.Locales.For(locale);
        var garment = (locale is "uz" or "ru" or "en") && garments.TryGetValue(product.GarmentType, out var definition)
            ? definition.For(locale)
            : product.GarmentType;

        // The preview route answers for every image, with the original when it has no preview.
        var images = product.Images
            .Select(image => new PublicImage(
                image.Role,
                CatalogueUrls.Media(image.Sha256),
                CatalogueUrls.Preview(image.Sha256),
                image.Width,
                image.Height,
                image.Alt ?? $"{copy.Name ?? garment} — {image.Role}",
                image.Sha256,
                image.Group))
            .ToList();
        return new PublicProduct(
            product.Id,
            product.GarmentType,
            garment,
            product.VariantCode,
            copy.Name ?? garment,
            copy.Fabric,
            copy.Decoration,
            copy.Description,
            copy.Status,
            product.Locales,
            product.Sizes,
            product.Pricing,
            images,
            product.Tags,
            product.Revision,
            product.UpdatedAt,
            product.Availability,
            product.AvailableSizes);
    }
}
