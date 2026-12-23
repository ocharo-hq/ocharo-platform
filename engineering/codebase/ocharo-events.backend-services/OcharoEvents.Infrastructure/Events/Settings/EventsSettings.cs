namespace OcharoEvents.Infrastructure.Events.Settings;

/// <summary>Holds the <c>Events</c> section: the WoD Events instance and the catalog served.</summary>
public sealed record EventsSettings
{
    /// <summary>Holds the section's name.</summary>
    public const string SectionName = "Events";

    /// <summary>Gets the WoD Events root URL; only a local run may leave it unset, answering 503.</summary>
    public string? BaseUrl { get; init; }

    /// <summary>Gets the catalog's slug, the one Ocharo's intake and import write.</summary>
    public string Catalog { get; init; } = "ocharo-fashion";
}
