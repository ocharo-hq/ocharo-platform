using System.Text.Json;
using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;

/// <summary>Maps a design snapshot to the pages, products and uploaded images it refers to.</summary>
public static partial class DesignReferenceMapper
{
    /// <summary>Tells whether a page is active; a page without the flag is.</summary>
    /// <param name="page">The page.</param>
    public static bool IsActive(JsonElement page)
    {
        return !page.TryGetProperty("isActive", out var active) || active.ValueKind == JsonValueKind.True;
    }

    /// <summary>Maps an image source to the SHA-256 of the upload it points at; null for any other source.</summary>
    /// <param name="source">The image source.</param>
    public static string? ToImageHash(string source)
    {
        var match = MediaRegex().Match(source);
        return match.Success ? match.Groups[1].Value : null;
    }

    /// <summary>Maps a snapshot to every uploaded image its PDF pages show.</summary>
    /// <param name="snapshot">The design snapshot.</param>
    public static IReadOnlyList<string> ToImageHashes(JsonElement snapshot)
    {
        return snapshot.GetProperty("pages").EnumerateArray()
            .SelectMany(ToPageImageHashes)
            .Distinct()
            .ToArray();
    }

    /// <summary>Maps one PDF page to the uploaded images it shows, repeats included.</summary>
    /// <param name="page">The PDF page.</param>
    public static IEnumerable<string> ToPageImageHashes(JsonElement page)
    {
        return page.GetProperty("elements").EnumerateArray()
            .Where(element => element.TryGetProperty("src", out _))
            .Select(element => ToImageHash(element.GetProperty("src").GetString()!))
            .OfType<string>();
    }

    /// <summary>Maps a snapshot to every product its web pages and PDF pages name.</summary>
    /// <param name="snapshot">The design snapshot.</param>
    public static IReadOnlyList<string> ToProductIds(JsonElement snapshot)
    {
        return CatalogueDefinitionMapper.ToDefinition(snapshot).WebPages
            .SelectMany(page => page.ProductIds)
            .Concat(snapshot.GetProperty("pages").EnumerateArray().SelectMany(ToPageProductIds))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
    }

    /// <summary>Maps one PDF page to the products it names: its list, its source and its elements.</summary>
    /// <param name="page">The PDF page.</param>
    public static IReadOnlyList<string> ToPageProductIds(JsonElement page)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        if (page.TryGetProperty("productIds", out _))
        {
            ids.UnionWith(page.RequireProductIds(300));
        }

        if (page.TryGetProperty("catalogueSource", out var source))
        {
            DesignRuleExtensions.Require(source.ValueKind == JsonValueKind.Object, "Invalid catalogue source.");
            AddProductId(ids, source);
        }

        foreach (var element in page.GetProperty("elements").EnumerateArray())
        {
            AddProductId(ids, element);
            if (element.TryGetProperty("binding", out var binding))
            {
                AddProductId(ids, binding);
            }
        }

        return ids.ToArray();
    }

    private static void AddProductId(HashSet<string> ids, JsonElement value)
    {
        if (!value.TryGetProperty("productId", out _))
        {
            return;
        }

        var id = value.RequireText("productId", 120);
        DesignRuleExtensions.Require(CatalogueSlug.IsValid(id), "Invalid product reference.");
        ids.Add(id);
    }

    [GeneratedRegex(@"^/api/catalogue/media/([a-f0-9]{64})(?:/preview)?\z")]
    private static partial Regex MediaRegex();
}
