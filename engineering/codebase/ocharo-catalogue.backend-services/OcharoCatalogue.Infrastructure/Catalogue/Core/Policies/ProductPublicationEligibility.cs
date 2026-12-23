using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;

/// <summary>
/// Decides the one exact-language publication boundary for feeds and immutable catalogue preparation.
/// </summary>
public static class ProductPublicationEligibility
{
    /// <summary>Tells whether <paramref name="product"/> may be published in <paramref name="locale"/>.</summary>
    /// <param name="product">The product.</param>
    /// <param name="locale">The catalogue language.</param>
    public static bool Eligible(ProductDocument product, string locale)
    {
        return ExclusionReason(product, locale) is null;
    }

    /// <summary>Tells whether <paramref name="product"/> may be published in at least one language.</summary>
    /// <param name="product">The product.</param>
    public static bool IsPublic(ProductDocument product)
    {
        return CatalogueLocales.All.Any(locale => Eligible(product, locale));
    }

    /// <summary>Gets why a product may not be published in a language; null when it may.</summary>
    /// <param name="product">The product.</param>
    /// <param name="locale">The catalogue language.</param>
    /// <returns>One of <see cref="ProductExclusionReasons"/>.</returns>
    public static string? ExclusionReason(ProductDocument product, string locale)
    {
        if (product.Status != ProductStatus.Active)
        {
            return ProductExclusionReasons.NotActive;
        }

        if (!CatalogueLocales.Supported(locale) || !IsApproved(product.Locales.For(locale)))
        {
            return ProductExclusionReasons.LanguageNotApproved;
        }

        if (ActiveImages(product).Count == 0)
        {
            return ProductExclusionReasons.NoActiveImage;
        }

        return product.Issues.Any(issue => issue.Status == IssueStatus.Open)
            ? ProductExclusionReasons.OpenQuestion
            : null;
    }

    /// <summary>Tells whether a language's copy is approved and holds a name.</summary>
    /// <param name="locale">The copy.</param>
    public static bool IsApproved(ProductLocale locale)
    {
        return locale.Status == LocaleStatus.Approved && !string.IsNullOrWhiteSpace(locale.Name);
    }

    /// <summary>Gets the product's active images, in display order.</summary>
    /// <param name="product">The product.</param>
    public static IReadOnlyList<ProductMedia> ActiveImages(ProductDocument product)
    {
        return product.Media
            .Where(
                image => image.IsActive && image.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            .ToList();
    }

    /// <summary>Gets the image group a catalogue page selects <paramref name="image"/> by.</summary>
    /// <param name="image">The image.</param>
    public static string MediaGroup(ProductMedia image)
    {
        return ProductMediaGroup.For(image);
    }

    /// <summary>Tells whether a price may be shown publicly; legacy non-overlapping bands remain readable, malformed or
    /// unconfirmed prices stay private.</summary>
    /// <param name="pricing">The product's pricing.</param>
    public static bool PublicPricing(ProductPricing? pricing)
    {
        return pricing is { Status: PricingStatus.Confirmed, Currency: "UZS" } && ValidTiers(pricing.Tiers);
    }

    /// <summary>Tells whether <paramref name="tiers"/> are well-formed, non-overlapping bands.</summary>
    /// <param name="tiers">The price tiers.</param>
    public static bool ValidTiers(IReadOnlyList<PriceTier>? tiers)
    {
        return tiers is { Count: > 0 } && TierProblem(tiers) is null;
    }

    /// <summary>Gets the rule <paramref name="tiers"/> break as price bands, or null when they break none.</summary>
    /// <param name="tiers">The price tiers.</param>
    public static string? TierProblem(IReadOnlyList<PriceTier> tiers)
    {
        if (tiers.Count > CatalogueBounds.MaximumPriceTiers)
        {
            return "Too many price tiers.";
        }

        if (tiers.Any(tier => tier is null))
        {
            return "A price tier is empty.";
        }

        var ordered = tiers.OrderBy(tier => tier.MinimumQuantity).ToList();
        for (var index = 0; index < ordered.Count; index++)
        {
            var tier = ordered[index];
            if (tier.MinimumQuantity < 1)
            {
                return "A price tier starts at quantity 1 or more.";
            }

            if (tier.MaximumQuantity < tier.MinimumQuantity)
            {
                return "A tier's maximum is below its minimum.";
            }

            if (tier.UnitPrice is < 0 or > CatalogueBounds.MaximumUnitPrice)
            {
                return "Unit price is out of range.";
            }

            if (index + 1 < ordered.Count
                && (tier.MaximumQuantity is null || tier.MaximumQuantity >= ordered[index + 1].MinimumQuantity))
            {
                return "Price tiers overlap; only the last tier may be open-ended.";
            }
        }

        return null;
    }

    /// <summary>
    /// Tells whether <paramref name="tiers"/> are the two agreed quantity bands new and changed price sheets use.
    /// </summary>
    /// <param name="tiers">The price tiers.</param>
    public static bool StandardBands(IReadOnlyList<PriceTier> tiers)
    {
        return tiers.Count == 2
            && tiers.Any(tier => tier.MinimumQuantity == 1 && tier.MaximumQuantity == 9)
            && tiers.Any(tier => tier.MinimumQuantity == 10 && tier.MaximumQuantity is null);
    }
}
