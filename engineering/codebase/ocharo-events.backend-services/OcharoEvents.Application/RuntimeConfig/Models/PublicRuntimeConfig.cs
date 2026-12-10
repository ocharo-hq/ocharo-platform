namespace OcharoEvents.Application.RuntimeConfig.Models;

/// <summary>Represents the public runtime settings, keyed by the config names the Events SPA declares.</summary>
public sealed record PublicRuntimeConfig
{

    public string? DeskUrl { get; init; }

    public string? CatalogueUrl { get; init; }

    public string? StudioUrl { get; init; }

    public string? MarketingUrl { get; init; }

    public string? EditorialUrl { get; init; }

    public string? BrandUrl { get; init; }

    public string? AtlasUrl { get; init; }

    public string? WearUrl { get; init; }

    public string? BlogUrl { get; init; }

    public string? EventsUrl { get; init; }
}
