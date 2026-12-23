namespace OcharoEvents.Application.RuntimeConfig.Models;

/// <summary>Represents the public runtime settings, keyed by the config names the Events SPA declares.</summary>
public sealed record PublicRuntimeConfig
{

    /// <summary>Gets the public address of Ocharo Desk; null when not served.</summary>
    public string? DeskUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Catalogue; null when not served.</summary>
    public string? CatalogueUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Studio; null when not served.</summary>
    public string? StudioUrl { get; init; }

    /// <summary>Gets the public address of the marketing site; null when not served.</summary>
    public string? MarketingUrl { get; init; }

    /// <summary>Gets the public address of the editorial site; null when not served.</summary>
    public string? EditorialUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Brand; null when not served.</summary>
    public string? BrandUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Atlas; null when not served.</summary>
    public string? AtlasUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Wear; null when not served.</summary>
    public string? WearUrl { get; init; }

    /// <summary>Gets the public address of the blog; null when not served.</summary>
    public string? BlogUrl { get; init; }

    /// <summary>Gets the public address of Ocharo Events; null when not served.</summary>
    public string? EventsUrl { get; init; }
}
