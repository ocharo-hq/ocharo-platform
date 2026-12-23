using System.Text.Json;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.Mappers;

/// <summary>Maps a design snapshot to its catalogue metadata; metadata breaking a rule fails as invalid.</summary>
public static class CatalogueDefinitionMapper
{
    private static readonly string[] Reserved =
    [
        "api",
        "admin",
        "edit",
        "new",
        "pages",
        "editions",
        "collections",
        "products",
        "catalogue",
        "catalogues",
        "assets",
        "media",
        "download",
        "downloads",
        "settings",
        "login",
        "logout",
    ];

    /// <summary>Maps <paramref name="snapshot"/> to its checked catalogue metadata.</summary>
    /// <param name="snapshot">The design snapshot.</param>
    public static CatalogueDefinition ToDefinition(JsonElement snapshot)
    {
        DesignRuleExtensions.Require(
            snapshot.TryGetProperty("catalogue", out var catalogue) && catalogue.ValueKind == JsonValueKind.Object,
            "Catalogue metadata is required.");
        var slug = catalogue.RequireText("slug", CatalogueBounds.MaximumDesignSlugLength);
        DesignRuleExtensions.Require(
            CatalogueSlug.IsValid(slug) && !Reserved.Contains(slug),
            "Choose an available lowercase catalogue slug.");
        var description = catalogue.RequireText(
            "description",
            2000,
            true);
        var active = catalogue.RequireFlag("isActive");
        DesignRuleExtensions.Require(
            catalogue.TryGetProperty("outputs", out var output) && output.ValueKind == JsonValueKind.Object,
            "Choose catalogue outputs.");
        var outputs = new CatalogueOutputs(output.RequireFlag("web"), output.RequireFlag("pdf"));
        DesignRuleExtensions.Require(outputs.Web || outputs.Pdf, "Enable a web or PDF output.");
        DesignRuleExtensions.Require(
            catalogue.TryGetProperty("web", out var web) && web.ValueKind == JsonValueKind.Object,
            "Web settings are required.");
        var theme = web.RequireText("theme", 20);
        DesignRuleExtensions.Require(theme is "editorial" or "grid", "Choose a supported web theme.");
        return new CatalogueDefinition(
            slug,
            description,
            active,
            outputs,
            theme,
            ToWebPages(web));
    }

    private static List<CatalogueWebPage> ToWebPages(JsonElement web)
    {
        DesignRuleExtensions.Require(
            web.TryGetProperty("pages", out var pages)
            && pages.ValueKind == JsonValueKind.Array
            && pages.GetArrayLength() <= 100,
            "Web pages must be an array of up to 100 items.");
        var result = new List<CatalogueWebPage>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        foreach (var page in pages.EnumerateArray())
        {
            var id = page.RequirePageId(ids, "Page IDs must be safe and distinct.");
            var title = page.RequireText("title");
            var layout = page.RequireText("layout", 20);
            DesignRuleExtensions.Require(
                layout is "spread" or "grid" or "collage",
                "Choose a supported web layout.");
            var products = page.RequireProductIds(1000);
            result.Add(new CatalogueWebPage(
                id,
                title,
                layout,
                page.RequireFlag("isActive"),
                products));
        }

        return result;
    }
}
