using OcharoEvents.Domain.Preferences.Models;

namespace OcharoEvents.Application.Preferences.Models;

/// <summary>Represents the Events filters a person saved for an organization, and when they saved them.</summary>
public sealed record SavedEventsFiltersModel
{
    /// <summary>Gets the saved filters.</summary>
    public required EventsFilters Filters { get; init; }

    /// <summary>Gets the instant of the last save, in UTC, to the millisecond.</summary>
    public required DateTimeOffset UpdatedAtUtc { get; init; }
}
