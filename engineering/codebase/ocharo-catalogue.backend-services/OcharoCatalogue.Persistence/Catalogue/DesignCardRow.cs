using System.Text.Json;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Represents what the gallery query reads of a design: its columns and a few document fields.</summary>
/// <remarks>The document fields are empty while <see cref="IsRead"/> is false.</remarks>
internal sealed record DesignCardRow(
    Guid Id,
    string Title,
    int Revision,
    bool Archived,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc,
    string Locale,
    string Slug,
    bool IsRead,
    string Description,
    bool IsActive,
    bool HasWeb,
    bool HasPdf,
    string Theme,
    int WebPageCount,
    int PdfPageCount)
{
    /// <summary>Gets the row with its document fields read from the stored text.</summary>
    /// <param name="document">The design's stored document.</param>
    public DesignCardRow ReadFrom(string document)
    {
        var snapshot = CatalogueJson.Read<JsonElement>(document);
        var catalogue = snapshot.GetProperty("catalogue");
        var outputs = catalogue.GetProperty("outputs");
        var web = catalogue.GetProperty("web");
        return this with
        {
            IsRead = true,
            Description = catalogue.GetProperty("description").GetString()!,
            IsActive = catalogue.GetProperty("isActive").GetBoolean(),
            HasWeb = outputs.GetProperty("web").GetBoolean(),
            HasPdf = outputs.GetProperty("pdf").GetBoolean(),
            Theme = web.GetProperty("theme").GetString()!,
            WebPageCount = web.GetProperty("pages").EnumerateArray().Count(IsActivePage),
            PdfPageCount = snapshot.GetProperty("pages").EnumerateArray().Count(IsActivePage),
        };
    }

    private static bool IsActivePage(JsonElement page)
    {
        return !page.TryGetProperty("isActive", out var active) || active.GetBoolean();
    }
}
