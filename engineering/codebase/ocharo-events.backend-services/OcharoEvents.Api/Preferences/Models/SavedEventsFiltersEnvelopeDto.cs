using System.Text.Json.Serialization;

namespace OcharoEvents.Api.Preferences.Models;

/// <summary>Represents a saved-filters answer, <c>{ "data": …, "revision": n }</c>, data null when none.</summary>
/// <remarks>The SDK's envelope drops a null payload, which the page could not tell from a bad answer.</remarks>
public sealed record SavedEventsFiltersEnvelopeDto
{
    /// <summary>Gets the saved filters, or null when nothing is saved.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public SavedEventsFiltersDto? Data { get; init; }

    /// <summary>Gets how many times the person's set has been saved; 0 when nothing is saved.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public required long Revision { get; init; }
}
