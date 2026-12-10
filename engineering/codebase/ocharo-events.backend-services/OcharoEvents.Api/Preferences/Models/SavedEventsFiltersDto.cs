namespace OcharoEvents.Api.Preferences.Models;

/// <summary>Represents a person's saved Events filters with the instant of the last save.</summary>
public sealed record SavedEventsFiltersDto
{
    /// <summary>Gets the saved filters.</summary>
    public required EventsFiltersDto Filters { get; init; }

    /// <summary>Gets the instant of the last save, an ISO 8601 UTC instant such as <c>2026-11-22T09:15:30.123Z</c>.</summary>
    public required DateTime UpdatedAtUtc { get; init; }
}
