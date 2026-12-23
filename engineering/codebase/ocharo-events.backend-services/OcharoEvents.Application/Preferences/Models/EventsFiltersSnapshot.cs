namespace OcharoEvents.Application.Preferences.Models;

/// <summary>Represents the current set of saved event filters, when there is one.</summary>
/// <param name="Filters">The saved filters, or null when nothing is saved.</param>
public sealed record EventsFiltersSnapshot(SavedEventsFiltersModel? Filters);
