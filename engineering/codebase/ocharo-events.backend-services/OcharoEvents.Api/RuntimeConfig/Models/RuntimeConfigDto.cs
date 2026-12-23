using System.Text.Json.Serialization;

namespace OcharoEvents.Api.RuntimeConfig.Models;

/// <summary>Represents the public runtime settings, keyed by the config names the Events SPA declares.</summary>
/// <remarks>Each key is pinned against camel-casing; an address left out is omitted, never null.</remarks>
public sealed record RuntimeConfigDto
{
    /// <summary>Gets the address of Ocharo Desk.</summary>
    [JsonPropertyName("OCHARO_DESK_URL")]
    public string? DeskUrl { get; init; }

    /// <summary>Gets the address of Ocharo Catalogue.</summary>
    [JsonPropertyName("OCHARO_CATALOGUE_URL")]
    public string? CatalogueUrl { get; init; }

    /// <summary>Gets the address of Ocharo Studio.</summary>
    [JsonPropertyName("OCHARO_STUDIO_URL")]
    public string? StudioUrl { get; init; }

    /// <summary>Gets the address of the marketing site.</summary>
    [JsonPropertyName("OCHARO_MARKETING_URL")]
    public string? MarketingUrl { get; init; }

    /// <summary>Gets the address of the editorial site.</summary>
    [JsonPropertyName("OCHARO_EDITORIAL_URL")]
    public string? EditorialUrl { get; init; }

    /// <summary>Gets the address of Ocharo Brand.</summary>
    [JsonPropertyName("OCHARO_BRAND_URL")]
    public string? BrandUrl { get; init; }

    /// <summary>Gets the address of Ocharo Atlas.</summary>
    [JsonPropertyName("OCHARO_ATLAS_URL")]
    public string? AtlasUrl { get; init; }

    /// <summary>Gets the address of Ocharo Wear.</summary>
    [JsonPropertyName("OCHARO_WEAR_URL")]
    public string? WearUrl { get; init; }

    /// <summary>Gets the address of the blog.</summary>
    [JsonPropertyName("OCHARO_BLOG_URL")]
    public string? BlogUrl { get; init; }

    /// <summary>Gets the address of Ocharo Events.</summary>
    [JsonPropertyName("OCHARO_EVENTS_URL")]
    public string? EventsUrl { get; init; }
}
