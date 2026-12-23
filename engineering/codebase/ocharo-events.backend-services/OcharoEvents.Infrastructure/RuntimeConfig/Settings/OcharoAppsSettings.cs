namespace OcharoEvents.Infrastructure.RuntimeConfig.Settings;

/// <summary>Holds the <c>OcharoApps</c> section: public addresses of the apps and sites Events links to.</summary>
/// <remarks>Every address is optional; the app menu keeps its build-time or local address for one left unset.</remarks>
public sealed record OcharoAppsSettings
{
    /// <summary>Holds the section's name.</summary>
    public const string SectionName = "OcharoApps";

    /// <summary>Gets the address of Ocharo Desk.</summary>
    public string? Desk { get; init; }
    /// <summary>Gets the address of Ocharo Catalogue.</summary>
    public string? Catalogue { get; init; }
    /// <summary>Gets the address of Ocharo Studio.</summary>
    public string? Studio { get; init; }
    /// <summary>Gets the address of the marketing site.</summary>
    public string? Marketing { get; init; }
    /// <summary>Gets the address of the editorial site.</summary>
    public string? Editorial { get; init; }
    /// <summary>Gets the address of Ocharo Brand.</summary>
    public string? Brand { get; init; }
    /// <summary>Gets the address of Ocharo Atlas.</summary>
    public string? Atlas { get; init; }
    /// <summary>Gets the address of Ocharo Wear.</summary>
    public string? Wear { get; init; }
    /// <summary>Gets the address of the blog.</summary>
    public string? Blog { get; init; }
    /// <summary>Gets the address of Ocharo Events.</summary>
    public string? Events { get; init; }
}
