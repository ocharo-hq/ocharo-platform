using OcharoEvents.Api.Preferences.Models;
using OcharoEvents.Application.Preferences.Models;

namespace OcharoEvents.Api.Preferences.Mappers;

/// <summary>Maps a person's saved Events filters, as the application holds them, to the answer's saved-filters projection.</summary>
public static class SavedEventsFiltersMapper
{
    /// <summary>Maps saved filters to the projection the page reads.</summary>
    /// <param name="saved">The saved filters to map.</param>
    /// <returns>The projection, its instant in UTC.</returns>
    public static SavedEventsFiltersDto Map(SavedEventsFiltersModel saved)
    {
        ArgumentNullException.ThrowIfNull(saved);
        return new SavedEventsFiltersDto
        {
            Filters = new EventsFiltersDto
            {
                Regions = saved.Filters.Regions,
                Kinds = saved.Filters.Kinds,
                Stages = saved.Filters.Stages,
                Cities = saved.Filters.Cities,
                Sources = saved.Filters.Sources,
            },
            UpdatedAtUtc = saved.UpdatedAtUtc.UtcDateTime,
        };
    }
}
