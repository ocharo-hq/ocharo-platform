using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

/// <summary>Maps a product document to what the public may see; the one place private facts are left out.</summary>
public static class ReleasedProductMapper
{
    /// <summary>Maps <paramref name="document"/> to its public facts and place; null when none is public.</summary>
    /// <param name="document">The product document.</param>
    /// <param name="revision">The product's revision.</param>
    /// <param name="updatedAt">When the revision was saved.</param>
    public static PlacedProduct? ToPlaced(
        ProductDocument document,
        int revision,
        DateTimeOffset updatedAt)
    {
        if (!CatalogueLocales.All.Any(code => ProductPublicationEligibility.Eligible(document, code)))
        {
            return null;
        }

        var released = ToReleased(
            document,
            revision,
            updatedAt);
        return new PlacedProduct(released, document.SortOrder);
    }

    /// <summary>Maps <paramref name="document"/> to its public facts, in every approved language.</summary>
    /// <param name="document">The product document.</param>
    /// <param name="revision">The product's revision.</param>
    /// <param name="updatedAt">When the revision was saved.</param>
    public static ReleasedProduct ToReleased(
        ProductDocument document,
        int revision,
        DateTimeOffset updatedAt)
    {
        var images = ProductPublicationEligibility.ActiveImages(document)
            .Select(image => new ReleasedImage(
                image.Role,
                image.Sha256,
                image.Width,
                image.Height,
                image.Alt,
                ProductPublicationEligibility.MediaGroup(image)))
            .ToArray();
        return new ReleasedProduct(
            document.Id,
            document.GarmentType,
            document.VariantCode,
            ApprovedLocales(document.Locales),
            document.Sizes,
            ToPricing(document.Pricing),
            images,
            document.Tags,
            revision,
            updatedAt,
            document.Availability,
            document.AvailableSizes);
    }

    /// <summary>Gets the languages a released product is public in, in display order.</summary>
    /// <param name="product">The released product.</param>
    public static IReadOnlyList<string> PublicLocales(ReleasedProduct product)
    {
        return CatalogueLocales.All.Where(code => IsPublic(product, code)).ToArray();
    }

    /// <summary>Tells whether a released product is public in a language.</summary>
    /// <param name="product">The released product.</param>
    /// <param name="locale">The catalogue language.</param>
    public static bool IsPublic(ReleasedProduct product, string locale)
    {
        return ProductPublicationEligibility.IsApproved(product.Locales.For(locale));
    }

    // The editor keeps a price of 0 for a band that is not set yet, so only the other bands are prices.
    private static PublicPricing? ToPricing(ProductPricing? pricing)
    {
        if (!ProductPublicationEligibility.PublicPricing(pricing))
        {
            return null;
        }

        var set = pricing! with { Tiers = pricing.Tiers.Where(tier => tier.UnitPrice > 0).ToArray() };
        return set.Tiers.Count == 0
            ? null
            : new PublicPricing(
                set.Currency,
                set.Status,
                set.RetailPrice,
                set.WholesalePrice,
                set.Tiers,
                set.Wording);
    }

    private static ProductLocales ApprovedLocales(ProductLocales source)
    {
        var additional = CatalogueLocales.All
            .Where(code => code is not ("uz" or "ru" or "en"))
            .Where(code => ProductPublicationEligibility.IsApproved(source.For(code)))
            .ToDictionary(
                code => code,
                code => source.For(code),
                StringComparer.Ordinal);
        return new ProductLocales(
            Approved(source.For("uz")),
            Approved(source.For("ru")),
            Approved(source.For("en")))
        {
            Additional = additional,
        };
    }

    private static ProductLocale Approved(ProductLocale locale)
    {
        return ProductPublicationEligibility.IsApproved(locale) ? locale : ProductLocale.Empty();
    }
}
