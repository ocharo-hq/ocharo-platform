namespace OcharoEvents.Domain.Preferences.Models;

/// <summary>Represents the Events page's filters a person chose: five lists of values, each trimmed and free of
/// duplicates, empty when that filter is off.</summary>
public sealed record EventsFilters
{
    /// <summary>Gets the filters with every list empty.</summary>
    public static EventsFilters Empty { get; } = new();

    /// <summary>Gets the chosen scopes (regions).</summary>
    public IReadOnlyList<string> Regions { get; init; } = [];

    /// <summary>Gets the chosen event kinds.</summary>
    public IReadOnlyList<string> Kinds { get; init; } = [];

    /// <summary>Gets the chosen tracking stages.</summary>
    public IReadOnlyList<string> Stages { get; init; } = [];

    /// <summary>Gets the chosen cities.</summary>
    public IReadOnlyList<string> Cities { get; init; } = [];

    /// <summary>Gets the chosen sources.</summary>
    public IReadOnlyList<string> Sources { get; init; } = [];
}
