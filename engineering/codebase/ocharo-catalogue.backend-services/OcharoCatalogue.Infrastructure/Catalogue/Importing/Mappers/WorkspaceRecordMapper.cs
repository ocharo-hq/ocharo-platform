using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.Mappers;

/// <summary>Maps a workspace JSON record (schema 1.x) to product fields; the input normalizer checks them.</summary>
public static partial class WorkspaceRecordMapper
{
    /// <summary>Holds the start of the ids given to the review questions a record brings.</summary>
    public const string IssuePrefix = "src-";

    /// <summary>Maps a record to its product fields; the sort order is its place within the garment family.</summary>
    /// <param name="json">The record.</param>
    /// <param name="id">The product id.</param>
    public static ProductInput ToInput(JsonObject json, string id)
    {
        var classification = json["classification"] as JsonObject;
        var locales = json["locales"] as JsonObject;
        var looksLikeLook = id.StartsWith("look", StringComparison.Ordinal);
        var suffix = VariantSuffix().Match(id);
        var number = suffix.Success && int.TryParse(suffix.Groups[2].Value, out var parsed) ? parsed : 0;
        return new ProductInput
        {
            Id = id,
            GarmentType = Text(classification?["garment_type"]) ?? (looksLikeLook ? "look" : ""),
            VariantCode = Text(classification?["variant_id"]) ?? (suffix.Success ? suffix.Groups[1].Value : "v01"),
            DesignId = Text(classification?["design_id"]),
            SortOrder = Math.Min(number, CatalogueBounds.MaximumSortOrder),
            Sizes = Strings(json["sizes"]),
            FabricCodes = Strings(classification?["fabric_codes"]),
            DecorationCodes = Strings(classification?["decoration_codes"]),
            Locales = new ProductLocales(
                Locale(locales?["uz"]),
                Locale(locales?["ru"]),
                Locale(locales?["en"])),
            Pricing = Pricing(json["pricing"] as JsonObject),
            Issues = Issues(json),
        };
    }

    /// <summary>Maps a record to the original supplied wording it keeps.</summary>
    /// <param name="json">The record.</param>
    public static string? ToVerbatim(JsonObject json)
    {
        return Text((json["source"] as JsonObject)?["verbatim"]);
    }

    /// <summary>Maps a record to the images it names, in display order.</summary>
    /// <param name="json">The record.</param>
    /// <param name="includeReferences">Whether the reference images come too.</param>
    public static IReadOnlyList<ImportImage> ToImages(JsonObject json, bool includeReferences)
    {
        var assets = json["assets"] as JsonObject;
        return
        [
            .. Images(assets?["cutout_images"], MediaRole.Cutout),
            .. Images(assets?["model_images"], MediaRole.Model),
            .. includeReferences ? Images(assets?["product_reference_images"], MediaRole.Reference) : [],
            .. Images(assets?["source_images"], MediaRole.Photo),
        ];
    }

    private static IEnumerable<ImportImage> Images(JsonNode? paths, string role)
    {
        return Strings(paths).Select(path => new ImportImage(path, role));
    }

    private static List<ReviewIssue> Issues(JsonObject json)
    {
        return ((json["review"] as JsonObject)?["issues"] as JsonArray ?? [])
            .OfType<JsonObject>()
            .Select((issue, index) => new ReviewIssue(
                $"{IssuePrefix}{index + 1}",
                Text(issue["field"]) ?? "general",
                Text(issue["status"]) == "resolved" ? IssueStatus.Resolved : IssueStatus.Open,
                Text(issue["question"]) ?? ""))
            .Where(issue => issue.Question.Length > 0)
            .ToList();
    }

    private static ProductLocale Locale(JsonNode? node)
    {
        var locale = node as JsonObject;
        return new ProductLocale(
            Text(locale?["status"]) == "approved" ? LocaleStatus.Approved : LocaleStatus.Draft,
            Text(locale?["name"]),
            Text(locale?["fabric"]),
            Text(locale?["decoration"]),
            Text(locale?["description"]));
    }

    private static ProductPricing? Pricing(JsonObject? node)
    {
        if (node?["tiers"] is not JsonArray { Count: > 0 } tiers)
        {
            return null;
        }

        return new ProductPricing(
            Text(node["currency"]) ?? "UZS",
            Text(node["status"]) == "user_confirmed" ? PricingStatus.Confirmed : PricingStatus.Draft,
            tiers.OfType<JsonObject>().Select(Tier).OrderBy(tier => tier.MinimumQuantity).ToList(),
            Text(node["wording_proposal"]));
    }

    private static PriceTier Tier(JsonObject tier)
    {
        return new PriceTier(
            Number<int>(tier, "minimum_quantity") ?? 1,
            Number<int>(tier, "maximum_quantity"),
            Number<long>(tier, "unit_price") ?? 0);
    }

    private static T? Number<T>(JsonObject tier, string name)
        where T : struct
    {
        if (tier[name] is not { } node)
        {
            return null;
        }

        if (node is JsonValue value && value.TryGetValue<T>(out var number))
        {
            return number;
        }

        throw CatalogueErrors.Invalid($"Its price tier has a {name} that is not a whole number.").ToException();
    }

    private static IReadOnlyList<string> Strings(JsonNode? node)
    {
        return (node as JsonArray ?? []).Select(Text).OfType<string>().ToList();
    }

    private static string? Text(JsonNode? node)
    {
        if (node is JsonValue value && value.TryGetValue<string>(out var text) && !string.IsNullOrWhiteSpace(text))
        {
            return text.Trim();
        }

        return null;
    }

    [GeneratedRegex(@"-(v(\d+))\z")]
    private static partial Regex VariantSuffix();
}
