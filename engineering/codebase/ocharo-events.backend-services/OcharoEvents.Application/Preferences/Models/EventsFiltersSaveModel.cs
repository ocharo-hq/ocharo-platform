using OcharoEvents.Domain.Preferences.Models;

namespace OcharoEvents.Application.Preferences.Models;

/// <summary>Represents what a save asks for: the filters, and the revision they were chosen over.</summary>
public sealed record EventsFiltersSaveModel
{
    /// <summary>Gets the filters to save.</summary>
    public required EventsFilters Filters { get; init; }

    /// <summary>Gets the revision the row must stand at, 0 for no row; null saves over whatever is stored.</summary>
    public long? ExpectedRevision { get; init; }
}
