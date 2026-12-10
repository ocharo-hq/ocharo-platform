using System.Text.Json.Serialization;

namespace OcharoEvents.Api.Preferences.Models;

/// <summary>Represents the <c>{ "data": … }</c> envelope of a saved-filters answer, whose data is written as <c>null</c> when a
/// person has nothing saved.</summary>
/// <remarks>The SDK's success envelope leaves a null payload out of the body, so the page could not tell "nothing saved" from
/// a malformed answer; this envelope keeps the key.</remarks>
public sealed record SavedEventsFiltersEnvelopeDto
{
    /// <summary>Gets the saved filters, or null when nothing is saved.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.Never)]
    public SavedEventsFiltersDto? Data { get; init; }
}
