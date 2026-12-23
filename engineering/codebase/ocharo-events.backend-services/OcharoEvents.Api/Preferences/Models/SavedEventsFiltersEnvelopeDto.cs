using System.Text.Json.Serialization;

namespace OcharoEvents.Api.Preferences.Models;

/// <summary>Represents the <c>{ "data": … }</c> envelope of a saved-filters answer, null when none is saved.</summary>
/// <remarks>The SDK's envelope drops a null payload, which the page could not tell from a bad answer.</remarks>
public sealed record SavedEventsFiltersEnvelopeDto
{
    /// <summary>Gets the saved filters, or null when nothing is saved.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public SavedEventsFiltersDto? Data { get; init; }
}
