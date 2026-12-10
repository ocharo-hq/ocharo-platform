namespace OcharoEvents.Api.Preferences.Models;

/// <summary>Represents the Events filters of a person's saved set.</summary>
public sealed record EventsFiltersDto
{
    /// <summary>Gets the chosen scopes (regions).</summary>
    public required IReadOnlyList<string> Regions { get; init; }

    /// <summary>Gets the chosen event kinds.</summary>
    public required IReadOnlyList<string> Kinds { get; init; }

    /// <summary>Gets the chosen tracking stages.</summary>
    public required IReadOnlyList<string> Stages { get; init; }

    /// <summary>Gets the chosen cities.</summary>
    public required IReadOnlyList<string> Cities { get; init; }

    /// <summary>Gets the chosen sources.</summary>
    public required IReadOnlyList<string> Sources { get; init; }
}
