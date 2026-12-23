using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.Validators;

/// <summary>Validates portable catalogue design snapshots; one that breaks a rule fails as invalid.</summary>
/// <remarks>No remote URL or file path in a snapshot is ever resolved.</remarks>
public static partial class CatalogueDesignValidator
{
    /// <summary>Holds the shared copy fields a design's text may bind to.</summary>
    public static readonly string[] CopyFields =
    [
        "collection",
        "coverNote",
        "header",
        "footer",
        "sizes",
        "pieces",
        "priceOnRequest",
        "prices",
        "materials",
        "decoration",
    ];

    /// <summary>Holds the price display flags of a design's web output.</summary>
    public static readonly string[] PriceFields =
    [
        "show",
        "showCurrency",
        "showQuantity",
        "showRetail",
        "showWholesale",
    ];

    /// <summary>Holds the image groups a design's web output may show.</summary>
    public static readonly string[] MediaGroups = ["all", "model", "product", "detail", "fabric"];

    private static readonly string[] ProductFields =
    [
        "name",
        "fabric",
        "decoration",
        "description",
        "details",
        "notes",
        "sizes",
        "price",
        "price-label",
        "currency",
    ];

    private const string InvalidRevision = "Invalid product revision evidence.";
    private const int MaximumNumberLength = 64;
    private const int MaximumNumberExponent = 400;

    private static readonly string[] ElementColors = ["color", "background", "borderColor"];

    private static readonly (string Key, double Min, double Max)[] ElementNumbers =
    [
        ("fontSize", 0.5, 200.0),
        ("lineHeight", 0.5, 4.0),
        ("letterSpacing", -5.0, 30.0),
        ("cropX", 0.0, 100.0),
        ("cropY", 0.0, 100.0),
        ("zoom", 1.0, 5.0),
        ("opacity", 0.0, 1.0),
        ("rotation", -360.0, 360.0),
        ("radius", 0.0, 1000.0),
        ("borderWidth", 0.0, 20.0),
    ];

    private static readonly string[] TemplateExtensions = [".png", ".jpg", ".jpeg", ".webp", ".svg"];

    /// <summary>Gets the catalogue languages a design may use.</summary>
    public static IReadOnlyList<string> Languages
    {
        get
        {
            return CatalogueLocales.All;
        }
    }

    /// <summary>Tells whether <paramref name="source"/> names an image bundled with the original template.</summary>
    /// <param name="source">The image source.</param>
    public static bool SafeTemplate(string source)
    {
        return source.StartsWith("/templates/catalogue-original/assets/", StringComparison.Ordinal)
            && !source.Split('/').Any(part => part is "." or "..")
            && source.All(character => char.IsAsciiLetterOrDigit(character) || character is '/' or '-' or '_' or '.')
            && TemplateExtensions.Any(extension => source.EndsWith(extension, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Validates a design's input and returns its snapshot, detached from the request.</summary>
    /// <param name="input">The design fields.</param>
    public static JsonElement Validate(CatalogueDesignInput input)
    {
        DesignRuleExtensions.Require(
            !string.IsNullOrWhiteSpace(input.Title) && input.Title.Length <= 160 && !input.Title.Any(char.IsControl),
            "Title must contain 1 to 160 characters.");
        var snapshot = input.Snapshot;
        DesignRuleExtensions.Require(snapshot.ValueKind == JsonValueKind.Object, "Snapshot must be an object.");
        DesignRuleExtensions.Require(
            Encoding.UTF8.GetByteCount(snapshot.GetRawText()) <= 1024 * 1024,
            "Snapshot exceeds 1 MiB.");
        var nodes = 0;
        try
        {
            ValidateTree(
                snapshot,
                0,
                ref nodes);
        }
        catch (InvalidOperationException exception)
        {
            // .NET holds no half of a surrogate pair, so reading such a key or text throws.
            throw CatalogueErrors.Invalid("Snapshot text has a character that cannot be read.").ToException(exception);
        }

        var version = snapshot.RequireNumber(
            "schemaVersion",
            1,
            1);
        DesignRuleExtensions.Require(
            version == 1 && snapshot.RequireText("kind") == "catalogue",
            "Choose a version 1 catalogue snapshot.");
        var locale = snapshot.RequireText("locale", 20);
        DesignRuleExtensions.Require(Languages.Contains(locale), "Choose a supported catalogue language.");
        snapshot.RequireText("templateId", 120);
        _ = CatalogueDefinitionMapper.ToDefinition(snapshot);
        DesignRuleExtensions.Require(
            snapshot.TryGetProperty("pages", out var pages)
            && pages.ValueKind == JsonValueKind.Array
            && pages.GetArrayLength() <= 100,
            "PDF pages must be an array of up to 100 items.");
        var ids = new HashSet<string>();
        foreach (var page in pages.EnumerateArray())
        {
            ValidatePage(page, ids);
        }

        if (snapshot.TryGetProperty("catalogueSettings", out var settings))
        {
            ValidateSettings(settings);
        }

        if (snapshot.TryGetProperty("productRevisions", out var revisions))
        {
            DesignRuleExtensions.Require(
                revisions.ValueKind == JsonValueKind.Object && revisions.EnumerateObject().Count() <= 1000,
                "Product revision evidence must be an object.");
            foreach (var entry in revisions.EnumerateObject())
            {
                DesignRuleExtensions.Require(
                    CatalogueSlug.IsValid(entry.Name) && entry.Value.IsRevision(),
                    InvalidRevision);
            }
        }

        _ = DesignReferenceMapper.ToProductIds(snapshot);
        return snapshot.Clone();
    }

    private static void ValidatePage(JsonElement page, HashSet<string> ids)
    {
        page.RequirePageId(ids, "PDF page IDs must be safe and distinct.");
        page.RequireText("title");
        page.RequireNumber(
            "width",
            10,
            1000);
        page.RequireNumber(
            "height",
            10,
            1000);
        Color(page, "background");
        if (page.TryGetProperty("isActive", out _))
        {
            page.RequireFlag("isActive");
        }

        if (page.TryGetProperty("productIds", out _))
        {
            page.RequireProductIds(300);
        }

        if (page.TryGetProperty("catalogueSource", out var source)
            && source.ValueKind == JsonValueKind.Object
            && source.TryGetProperty("productRevision", out var sourceRevision))
        {
            DesignRuleExtensions.Require(sourceRevision.IsRevision(), InvalidRevision);
        }

        DesignRuleExtensions.Require(
            page.TryGetProperty("elements", out var elements)
            && elements.ValueKind == JsonValueKind.Array
            && elements.GetArrayLength() <= 300,
            "PDF elements must be an array of up to 300 items.");
        var elementIds = new HashSet<string>();
        foreach (var element in elements.EnumerateArray())
        {
            ValidateElement(element, elementIds);
        }
    }

    private static void ValidateElement(JsonElement element, HashSet<string> elementIds)
    {
        var elementId = element.RequireText("id", 256);
        DesignRuleExtensions.Require(elementIds.Add(elementId), "Element IDs must be distinct.");
        element.RequireText("label", 256);
        var type = element.RequireText("type", 20);
        DesignRuleExtensions.Require(type is "text" or "image" or "shape", "Choose a supported element type.");
        element.RequireNumber(
            "x",
            -1000,
            1000);
        element.RequireNumber(
            "y",
            -1000,
            1000);
        element.RequireNumber(
            "width",
            0.1,
            2000);
        element.RequireNumber(
            "height",
            0.1,
            2000);
        if (element.TryGetProperty("src", out _))
        {
            var source = element.RequireText("src", 300);
            DesignRuleExtensions.Require(
                DesignReferenceMapper.ToImageHash(source) is not null || SafeTemplate(source),
                "Images must use uploaded catalogue media or the bundled original template.");
        }

        foreach (var key in ElementColors)
        {
            if (element.TryGetProperty(key, out _))
            {
                Color(element, key);
            }
        }

        if (element.TryGetProperty("text", out _))
        {
            element.RequireText(
                "text",
                10000,
                true);
        }

        if (element.TryGetProperty("direction", out _))
        {
            DesignRuleExtensions.Require(element.RequireText("direction") is "ltr" or "rtl", "Invalid text direction.");
        }

        foreach (var (key, min, max) in ElementNumbers)
        {
            if (element.TryGetProperty(key, out _))
            {
                element.RequireNumber(
                    key,
                    min,
                    max);
            }
        }

        if (element.TryGetProperty("binding", out var binding))
        {
            ValidateBinding(
                element,
                binding,
                type);
        }
    }

    private static void ValidateBinding(
        JsonElement element,
        JsonElement binding,
        string type)
    {
        DesignRuleExtensions.Require(
            type == "text" && binding.ValueKind == JsonValueKind.Object,
            "Only text supports field bindings.");
        var kind = binding.RequireText("kind", 20);
        var field = binding.RequireText("field", 30);
        var known = kind == "shared" ? CopyFields.Contains(field) : kind == "product" && ProductFields.Contains(field);
        DesignRuleExtensions.Require(known, "Unknown catalogue binding.");
        if (kind == "product")
        {
            DesignRuleExtensions.Require(
                binding.TryGetProperty("productId", out _) || element.TryGetProperty("productId", out _),
                "Product bindings need a product.");
        }

        if (binding.TryGetProperty("index", out _) || field is "price" or "price-label")
        {
            var index = binding.RequireNumber(
                "index",
                0,
                49);
            DesignRuleExtensions.Require(index % 1 == 0, "Price index must be an integer.");
        }
    }

    private static void ValidateSettings(JsonElement settings)
    {
        DesignRuleExtensions.Require(
            settings.ValueKind == JsonValueKind.Object,
            "Catalogue settings must be an object.");
        var group = settings.RequireText("mediaGroup", 20);
        DesignRuleExtensions.Require(MediaGroups.Contains(group), "Choose a supported image group.");
        DesignRuleExtensions.Require(
            settings.TryGetProperty("priceDisplay", out var display) && display.ValueKind == JsonValueKind.Object,
            "Price display settings are required.");
        foreach (var key in PriceFields)
        {
            display.RequireFlag(key);
        }

        DesignRuleExtensions.Require(
            settings.TryGetProperty("copyByLocale", out var copies)
            && copies.ValueKind == JsonValueKind.Object
            && copies.EnumerateObject().Count() <= Languages.Count,
            "Catalogue copy must contain supported languages.");
        foreach (var item in copies.EnumerateObject())
        {
            DesignRuleExtensions.Require(Languages.Contains(item.Name), "Unsupported copy language.");
            foreach (var key in CopyFields)
            {
                item.Value.RequireText(
                    key,
                    1000,
                    true);
            }
        }
    }

    private static void Color(JsonElement value, string key)
    {
        var color = value.RequireText(key, 7);
        DesignRuleExtensions.Require(ColorRegex().IsMatch(color), "Colors must use six-digit hex values.");
    }

    private static void ValidateTree(
        JsonElement value,
        int depth,
        ref int nodes)
    {
        DesignRuleExtensions.Require(depth <= 32 && ++nodes <= 20000, "Snapshot exceeds its depth or node limit.");
        if (value.ValueKind == JsonValueKind.Object)
        {
            var names = new HashSet<string>();
            foreach (var item in value.EnumerateObject())
            {
                DesignRuleExtensions.Require(
                    names.Add(item.Name)
                    && names.Count <= 2000
                    && item.Name.Length is > 0 and <= 256
                    && !item.Name.Any(char.IsControl)
                    && item.Name is not ("__proto__" or "prototype" or "constructor"),
                    "Invalid snapshot keys.");
                ValidateTree(
                    item.Value,
                    depth + 1,
                    ref nodes);
            }
        }

        if (value.ValueKind == JsonValueKind.Array)
        {
            DesignRuleExtensions.Require(value.GetArrayLength() <= 2000, "Snapshot arrays exceed 2000 items.");
            foreach (var item in value.EnumerateArray())
            {
                ValidateTree(
                    item,
                    depth + 1,
                    ref nodes);
            }
        }

        if (value.ValueKind == JsonValueKind.String)
        {
            var text = value.GetString()!;
            DesignRuleExtensions.Require(text.Length <= 65536 && !text.Contains('\0'), "Invalid snapshot text.");
        }

        if (value.ValueKind == JsonValueKind.Number)
        {
            DesignRuleExtensions.Require(
                IsStorableNumber(value.GetRawText())
                && value.TryGetDouble(out var number)
                && double.IsFinite(number)
                && Math.Abs(number) <= 1e12,
                "Invalid snapshot number.");
        }
    }

    // jsonb keeps every digit of a number, so one that reads as zero here can still be too long for it.
    private static bool IsStorableNumber(string number)
    {
        var exponent = number.IndexOfAny(['e', 'E']);
        return number.Length <= MaximumNumberLength
            && (exponent < 0
                || (int.TryParse(number.AsSpan(exponent + 1), CultureInfo.InvariantCulture, out var power)
                    && power is >= -MaximumNumberExponent and <= MaximumNumberExponent));
    }

    [GeneratedRegex(@"^#[a-fA-F0-9]{6}\z")]
    private static partial Regex ColorRegex();
}
