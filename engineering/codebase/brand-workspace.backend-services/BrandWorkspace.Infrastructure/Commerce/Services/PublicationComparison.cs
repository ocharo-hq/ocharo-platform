using BrandWorkspace.Application.Commerce.Models;
using BrandWorkspace.Domain.Commerce.Models;

namespace BrandWorkspace.Infrastructure.Commerce.Services;

/// <summary>Names what leaves the public site when one snapshot of a brand replaces another.</summary>
public static class PublicationComparison
{
    /// <summary>Compares what <paramref name="live"/> serves with what <paramref name="next"/> would.</summary>
    /// <param name="live">The snapshot of the live release.</param>
    /// <param name="next">The snapshot about to be published.</param>
    public static PublicationRemovals Removals(CommerceSnapshot live, CommerceSnapshot next)
    {
        var names = new List<string>();
        var approvable = new List<Guid>();
        var served = CommerceRules.ServedEditions(next).ToDictionary(Key);
        foreach (var edition in CommerceRules.ServedEditions(live))
        {
            if (served.TryGetValue(Key(edition), out var kept))
            {
                names.AddRange(Outputs(edition, live, kept, next));
                continue;
            }
            names.Add(Name(edition));
            var prepared = next.CatalogueEditions.FirstOrDefault(e => Key(e) == Key(edition));
            if (prepared is { ApprovedForPublication: false } && CommerceRules.EditionPublishable(prepared, next))
                approvable.Add(prepared.Id);
        }
        names.AddRange(Products(live, next));
        return new PublicationRemovals(names, approvable);
    }

    /// <summary>Names the outputs a kept catalogue loses, and the products it loses that its language keeps.</summary>
    private static IEnumerable<string> Outputs(
        CatalogueEdition edition,
        CommerceSnapshot live,
        CatalogueEdition kept,
        CommerceSnapshot next)
    {
        var (web, nextWeb) = (WebProducts(edition, live), WebProducts(kept, next));
        var (pdf, nextPdf) = (CommerceRules.PdfEligible(edition, live), CommerceRules.PdfEligible(kept, next));
        if (web.Count > 0 && nextWeb.Count == 0) yield return $"the web version of {Name(edition)}";
        if (pdf && !nextPdf) yield return $"the PDF of {Name(edition)}";
        var dropped = nextWeb.Count > 0 ? web.Except(nextWeb) : [];
        if (pdf && nextPdf) dropped = dropped.Union(PdfProducts(edition).Except(PdfProducts(kept)));
        foreach (var id in dropped.Where(id => IsPublic(next, id, edition.Locale)))
            yield return $"product '{id}' from {Name(edition)}";
    }

    /// <summary>Names the languages that lose every product, then each product with the languages it leaves.</summary>
    private static IEnumerable<string> Products(CommerceSnapshot live, CommerceSnapshot next)
    {
        var left = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        foreach (var locale in CatalogueLanguages.Codes)
        {
            var before = PublicProducts(live, locale);
            var after = PublicProducts(next, locale).ToHashSet(StringComparer.Ordinal);
            if (before.Count > 0 && after.Count == 0)
            {
                yield return $"every product in {locale}";
                continue;
            }
            foreach (var id in before.Where(id => !after.Contains(id)))
            {
                if (!left.TryGetValue(id, out var locales)) left[id] = locales = [];
                locales.Add(locale);
            }
        }
        foreach (var (id, locales) in left) yield return $"product '{id}' ({string.Join(", ", locales)})";
    }

    private static List<string> PublicProducts(CommerceSnapshot snapshot, string locale) => snapshot.Products
        .Where(product => ProductPublicationEligibility.Eligible(product, locale))
        .Select(product => product.Document.Id)
        .ToList();

    /// <summary>Gets the products a named catalogue's web pages serve.</summary>
    private static HashSet<string> WebProducts(CatalogueEdition edition, CommerceSnapshot snapshot) =>
        edition.Slug is null || edition.Web is not { } web
            ? []
            : web.Pages
                .Where(page => page.IsActive)
                .SelectMany(page => page.ProductIds)
                .Where(id => IsPublic(snapshot, id, edition.Locale))
                .ToHashSet(StringComparer.Ordinal);

    private static IEnumerable<string> PdfProducts(CatalogueEdition edition) =>
        edition.Pages.SelectMany(page => page.ProductIds).Distinct(StringComparer.Ordinal);

    private static bool IsPublic(CommerceSnapshot snapshot, string productId, string locale) =>
        snapshot.Products.Any(product =>
            product.Document.Id == productId && ProductPublicationEligibility.Eligible(product, locale));

    private static (string? Slug, string Locale) Key(CatalogueEdition edition) => (edition.Slug, edition.Locale);

    private static string Name(CatalogueEdition edition) => edition.Slug is null
        ? $"the {edition.Locale} catalogue"
        : $"catalogue '{edition.Slug}' ({edition.Locale})";
}
