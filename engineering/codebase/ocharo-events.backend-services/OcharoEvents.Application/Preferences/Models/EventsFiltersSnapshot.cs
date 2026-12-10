namespace OcharoEvents.Application.Preferences.Models;

/// <summary>Represents the current set of saved event filters, when there is one.</summary>
public sealed record EventsFiltersSnapshot(SavedEventsFiltersModel? Filters);
