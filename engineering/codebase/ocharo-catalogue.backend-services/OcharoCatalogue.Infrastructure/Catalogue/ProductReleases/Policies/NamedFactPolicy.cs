using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

/// <summary>Decides whether an earlier build's save would show the public something a person had saved.</summary>
/// <remarks>An approved draft or a restored revision carries a person's words under nobody's name.</remarks>
public static class NamedFactPolicy
{
    /// <summary>Tells whether <paramref name="saved"/> newly shows a fact that a named revision holds.</summary>
    /// <param name="shown">The revision the release shows.</param>
    /// <param name="saved">The revision an earlier build saved.</param>
    /// <param name="named">Every revision of the product that this build saved.</param>
    public static bool IsNewlyShown(
        ProductDocument shown,
        ProductDocument saved,
        IEnumerable<ProductDocument> named)
    {
        var added = Facts(PublicPart(saved)).Except(Facts(PublicPart(shown))).ToHashSet();
        return added.Count > 0 && named.Any(document => Facts(document).Any(added.Contains));
    }

    private static ProductDocument PublicPart(ProductDocument document)
    {
        return document with
        {
            Locales = new ProductLocales(
                Approved(document, "uz"),
                Approved(document, "ru"),
                Approved(document, "en"))
            {
                Additional = CatalogueLocales.All
                    .Where(code => code is not ("uz" or "ru" or "en"))
                    .ToDictionary(
                        code => code,
                        code => Approved(document, code),
                        StringComparer.Ordinal),
            },
            Pricing = ProductPublicationEligibility.PublicPricing(document.Pricing) ? document.Pricing : null,
            Media = ProductPublicationEligibility.ActiveImages(document),
            Stock = document.MadeToOrder ? null : document.Stock,
        };
    }

    private static ProductLocale Approved(ProductDocument document, string locale)
    {
        var copy = document.Locales.For(locale);
        return ProductPublicationEligibility.IsApproved(copy) ? copy : ProductLocale.Empty();
    }

    // Everything a release may show, with private parts too when the document still has them.
    private static IEnumerable<(string Name, string? Value)> Facts(ProductDocument document)
    {
        IEnumerable<(string Name, string? Value)> facts =
        [
            ("garmentType", document.GarmentType),
            ("variantCode", document.VariantCode),
            ("priceWording", document.Pricing?.Wording),
            ("stock", document.Stock is null ? null : CatalogueJson.Write(document.Stock)),
            .. CatalogueLocales.All.SelectMany(code => CopyFacts(code, document.Locales.For(code))),
            .. (document.Pricing?.Tiers ?? [])
                .Where(tier => tier is { UnitPrice: > 0 })
                .Select(tier => ($"price {tier.MinimumQuantity}", (string?)$"{tier.UnitPrice}")),
            .. document.Media.SelectMany(image => new[] { ("image", image.Sha256), ("alt", image.Alt) }),
            .. document.Sizes.Select(size => ("size", (string?)size)),
            .. document.Tags.Select(tag => ("tag", (string?)tag)),
        ];
        return facts.Where(fact => !string.IsNullOrWhiteSpace(fact.Value));
    }

    private static IEnumerable<(string Name, string? Value)> CopyFacts(string locale, ProductLocale copy)
    {
        return
        [
            ($"{locale} name", copy.Name),
            ($"{locale} fabric", copy.Fabric),
            ($"{locale} decoration", copy.Decoration),
            ($"{locale} description", copy.Description),
        ];
    }
}
