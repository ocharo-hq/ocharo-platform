using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Policies;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

/// <summary>Maps product input to a normalized product document; input that breaks a catalogue rule fails as invalid
/// through the mediator's exception bridge.</summary>
public static class ProductInputNormalizer
{
    // Fixed routes of the API and the app hold these places, so a product there could never be opened.
    private static readonly string[] ReservedIds = ["bulk", "copy", "new", "stock"];

    /// <summary>Refuses an id a new product cannot take, since a fixed route holds its place.</summary>
    /// <param name="id">The id of the product to create.</param>
    public static void RequireFreeId(string id)
    {
        if (ReservedIds.Contains(id))
        {
            throw Invalid($"Id '{id}' is reserved. Choose another id.");
        }
    }

    /// <summary>Refuses more images than a product holds; one that has more already may not gain any.</summary>
    /// <param name="count">How many images the product would have.</param>
    /// <param name="stored">How many images it has now.</param>
    public static void RequireImageCount(int count, int stored)
    {
        if (count > Math.Max(CatalogueBounds.MaximumImages, stored))
        {
            throw Invalid($"Too many images (max {CatalogueBounds.MaximumImages}).");
        }
    }

    /// <summary>Maps <paramref name="input"/> to the document saved under <paramref name="id"/>.</summary>
    /// <param name="input">The product fields.</param>
    /// <param name="id">The product id.</param>
    /// <param name="settings">The catalogue settings.</param>
    /// <param name="current">The parts of the stored document the input cannot replace.</param>
    public static ProductDocument ToDocument(
        ProductInput input,
        string id,
        CatalogueSettings settings,
        ProductCurrentParts current)
    {
        if (!CatalogueSlug.IsValid(id) || id.Length > CatalogueBounds.MaximumIdLength)
        {
            throw Invalid(
                $"Id must be lowercase letters, digits and single hyphens (max {CatalogueBounds.MaximumIdLength}).");
        }

        var garmentType = input.GarmentType.Trim();
        if (settings.GarmentTypes.All(garment => garment.Key != garmentType))
        {
            throw Invalid($"Unknown garment type '{garmentType}'. Add it in settings first.");
        }

        var variant = (input.VariantCode ?? "").Trim();
        if (!CatalogueSlug.IsValid(variant) || variant.Length > CatalogueBounds.MaximumVariantCodeLength)
        {
            throw Invalid("Variant code must be a short slug such as v07.");
        }

        if (!ProductStatus.All.Contains(input.Status))
        {
            throw Invalid("Unknown product status.");
        }

        var locales = input.Locales ?? current.Locales ?? ProductLocales.Empty();
        var sizes = Codes(
            input.Sizes,
            CatalogueBounds.MaximumSizeLength,
            "size");
        var document = new ProductDocument
        {
            Id = id,
            GarmentType = garmentType,
            VariantCode = variant,
            DesignId = Clean(input.DesignId, CatalogueBounds.MaximumDesignFamilyLength),
            Status = input.Status,
            SortOrder = Math.Clamp(
                input.SortOrder,
                -CatalogueBounds.MaximumSortOrder,
                CatalogueBounds.MaximumSortOrder),
            Sizes = sizes,
            FabricCodes = Codes(
                input.FabricCodes,
                CatalogueBounds.MaximumCodeLength,
                "fabric code"),
            DecorationCodes = Codes(
                input.DecorationCodes,
                CatalogueBounds.MaximumCodeLength,
                "decoration code"),
            Tags = Codes(
                input.Tags,
                CatalogueBounds.MaximumCodeLength,
                "tag"),
            Locales = Locales(locales, current.Locales),
            Pricing = Pricing(
                input.Pricing,
                settings.Currency,
                current.Pricing),
            Media = Media(input.Media, current.Media),
            Issues = Issues(input.Issues, current.Issues ?? []),
            SourceVerbatim = current.SourceVerbatim,
            Source = current.Source,
            Notes = Clean(input.Notes, CatalogueBounds.MaximumDescriptionLength),
            Stock = Stock(input.Stock, sizes),
            MadeToOrder = input.MadeToOrder,
        };
        if (ProductActivationPolicy.Problem(document) is { } problem)
        {
            throw Invalid($"Cannot activate: {problem}.");
        }

        return document;
    }

    /// <summary>Maps localized copy to its normalized form; an added language left out keeps its copy.</summary>
    /// <remarks>Null or blank draft copy removes an added language; changed approved wording is a draft.</remarks>
    /// <param name="locales">The copy the caller sent.</param>
    /// <param name="previous">The stored copy; null for a new product.</param>
    public static ProductLocales Locales(ProductLocales locales, ProductLocales? previous = null)
    {
        var additional = new Dictionary<string, ProductLocale>(StringComparer.Ordinal);
        if (previous?.Additional is { } retained)
        {
            foreach (var entry in retained)
            {
                additional[entry.Key] = entry.Value;
            }
        }

        foreach (var entry in locales.Additional ?? new Dictionary<string, ProductLocale>())
        {
            if (!CatalogueLocales.Supported(entry.Key) || entry.Key is "uz" or "ru" or "en")
            {
                throw Invalid($"Unsupported additional catalogue language '{entry.Key}'.");
            }

            var copy = Locale(
                entry.Value,
                entry.Key,
                previous);
            if (copy == ProductLocale.Empty())
            {
                additional.Remove(entry.Key);
            }
            else
            {
                additional[entry.Key] = copy;
            }
        }

        var uz = Locale(
            locales.Uz,
            "uz",
            previous);
        var ru = Locale(
            locales.Ru,
            "ru",
            previous);
        var en = Locale(
            locales.En,
            "en",
            previous);
        return new ProductLocales(
            uz,
            ru,
            en)
        {
            Additional = additional,
        };
    }

    /// <summary>Maps stock per size to every offered size, or refuses sizes the product does not offer.</summary>
    /// <param name="stock">The pieces on hand per size; null stops tracking.</param>
    /// <param name="sizes">The offered sizes.</param>
    public static IReadOnlyDictionary<string, int>? Stock(
        IReadOnlyDictionary<string, int>? stock,
        IReadOnlyList<string> sizes)
    {
        if (stock is null)
        {
            return null;
        }

        var unknown = stock.Keys.Where(key => !sizes.Contains(key)).ToList();
        if (unknown.Count > 0)
        {
            throw Invalid($"Stock names sizes the product does not offer: {string.Join(", ", unknown)}.");
        }

        if (stock.Values.Any(value => value is < 0 or > CatalogueBounds.MaximumStockPerSize))
        {
            throw Invalid(FormattableString.Invariant(
                $"Stock per size must be between 0 and {CatalogueBounds.MaximumStockPerSize:N0}."));
        }

        return sizes.ToDictionary(size => size, size => stock.GetValueOrDefault(size));
    }

    /// <summary>Tells whether two prices are the same sheet: currency, status, wording and tiers.</summary>
    /// <param name="a">One price sheet.</param>
    /// <param name="b">The other price sheet.</param>
    public static bool SamePricing(ProductPricing? a, ProductPricing? b)
    {
        if (a is null || b is null)
        {
            return a is null && b is null;
        }

        return a.Currency == b.Currency && a.Status == b.Status && a.Wording == b.Wording && a.Tiers.SequenceEqual(
            b.Tiers);
    }

    private static ProductLocale Locale(
        ProductLocale? locale,
        string code,
        ProductLocales? stored)
    {
        locale ??= ProductLocale.Empty();
        if (!LocaleStatus.All.Contains(locale.Status))
        {
            throw Invalid($"Unknown {code} copy status.");
        }

        var normalized = new ProductLocale(
            locale.Status,
            Clean(locale.Name, CatalogueBounds.MaximumNameLength),
            Clean(locale.Fabric, CatalogueBounds.MaximumTextLength),
            Clean(locale.Decoration, CatalogueBounds.MaximumTextLength),
            Clean(locale.Description, CatalogueBounds.MaximumDescriptionLength));
        if (normalized.Status == LocaleStatus.Approved && normalized.Name is null)
        {
            throw Invalid($"Approved {code} copy needs a name.");
        }

        // An approval covers the wording it was given for, so new wording waits for its own.
        var replacesApproved = stored?.For(code) is { Status: LocaleStatus.Approved } approved
            && !IsSameWording(normalized, approved);
        return replacesApproved ? normalized with { Status = LocaleStatus.Draft } : normalized;
    }

    private static bool IsSameWording(ProductLocale a, ProductLocale b)
    {
        return Trimmed(a.Name) == Trimmed(b.Name)
            && Trimmed(a.Fabric) == Trimmed(b.Fabric)
            && Trimmed(a.Decoration) == Trimmed(b.Decoration)
            && Trimmed(a.Description) == Trimmed(b.Description);
    }

    private static ProductPricing? Pricing(
        ProductPricing? pricing,
        string currency,
        ProductPricing? previous)
    {
        if (pricing?.Tiers is not { Count: > 0 })
        {
            return null;
        }

        if (!PricingStatus.All.Contains(pricing.Status))
        {
            throw Invalid("Unknown pricing status.");
        }

        if (!string.Equals(
            pricing.Currency,
            currency,
            StringComparison.Ordinal))
        {
            throw Invalid($"Prices are recorded in {currency}.");
        }

        if (ProductPublicationEligibility.TierProblem(pricing.Tiers) is { } problem)
        {
            throw Invalid(problem);
        }

        var tiers = pricing.Tiers.OrderBy(tier => tier.MinimumQuantity).ToList();
        if (!ProductPublicationEligibility.StandardBands(tiers)
            && (previous is null || !SamePricing(previous, pricing)))
        {
            throw Invalid("Use the two price bands: 1–9 pieces and 10+ pieces.");
        }

        return new ProductPricing(
            currency,
            pricing.Status,
            tiers,
            Clean(pricing.Wording, CatalogueBounds.MaximumTextLength));
    }

    private static IReadOnlyList<ProductMedia> Media(
        IReadOnlyList<MediaInput>? input,
        IReadOnlyList<ProductMedia> current)
    {
        if (input is null)
        {
            return current;
        }

        RequireImageCount(input.Count, current.Count);
        var byId = current.ToDictionary(media => media.Id);
        var result = new List<ProductMedia>();
        foreach (var item in input)
        {
            if (item?.Id is null || !byId.TryGetValue(item.Id, out var existing))
            {
                throw Invalid("Upload images before referencing them.");
            }

            if (!MediaRole.All.Contains(item.Role))
            {
                throw Invalid("Choose a recognised image role.");
            }

            if (result.Any(media => media.Id == item.Id))
            {
                throw Invalid("An image is listed twice.");
            }

            var group = item.Group is null ? existing.Group : Trimmed(item.Group);
            if (group is not null && !ProductMediaGroup.All.Contains(group))
            {
                throw Invalid("Choose a recognised image group.");
            }

            result.Add(existing with
            {
                Role = item.Role,
                Alt = Clean(item.Alt, CatalogueBounds.MaximumAltLength),
                IsActive = item.IsActive ?? existing.IsActive,
                Group = group,
            });
        }

        return result;
    }

    private static IReadOnlyList<ReviewIssue> Issues(
        IReadOnlyList<ReviewIssue>? issues,
        IReadOnlyList<ReviewIssue> current)
    {
        // A product saved before the bounds keeps what it has: its notes may shrink, and their ids stay.
        if (issues?.Count > Math.Max(CatalogueBounds.MaximumIssues, current.Count))
        {
            throw Invalid($"Too many review notes (max {CatalogueBounds.MaximumIssues}).");
        }

        var ids = current.Select(issue => issue.Id).ToHashSet(StringComparer.Ordinal);
        return (issues ?? []).Select(issue => Issue(issue, ids)).ToList();
    }

    private static ReviewIssue Issue(ReviewIssue? issue, IReadOnlySet<string> storedIds)
    {
        if (issue is null)
        {
            throw Invalid("A review note is empty.");
        }

        if (!IssueStatus.All.Contains(issue.Status))
        {
            throw Invalid("Unknown review status.");
        }

        var question = Clean(issue.Question, CatalogueBounds.MaximumQuestionLength)
            ?? throw Invalid("A review note needs text.");
        var id = issue.Id is not null && storedIds.Contains(issue.Id)
            ? issue.Id
            : Clean(issue.Id, CatalogueBounds.MaximumIdLength);
        return new ReviewIssue(
            id ?? Guid.NewGuid().ToString("N")[..10],
            Clean(issue.Field, CatalogueBounds.MaximumIssueFieldLength) ?? "general",
            issue.Status,
            question);
    }

    private static IReadOnlyList<string> Codes(
        IReadOnlyList<string>? values,
        int maxLength,
        string what)
    {
        if (values?.Any(value => value is null) == true)
        {
            throw Invalid($"A {what} is empty.");
        }

        var list = (values ?? [])
            .Select(value => value.Trim())
            .Where(value => value.Length > 0)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        if (list.Count > CatalogueBounds.MaximumCodes)
        {
            throw Invalid($"Too many {what}s (max {CatalogueBounds.MaximumCodes}).");
        }

        if (list.Any(value => value.Length > maxLength))
        {
            throw Invalid($"A {what} is longer than {maxLength} characters.");
        }

        return list;
    }

    private static string? Clean(string? value, int max)
    {
        var trimmed = Trimmed(value);
        if (trimmed?.Length > max)
        {
            throw Invalid($"Text is longer than {max} characters.");
        }

        return trimmed;
    }

    private static string? Trimmed(string? value)
    {
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    private static Exception Invalid(string message)
    {
        return CatalogueErrors.Invalid(message).ToException();
    }
}
