namespace BrandWorkspace.Application.RuntimeConfig.Models;

/// <summary>
/// Represents the public settings the SPA reads once at startup, under its own config names; an address left out is
/// absent.
/// </summary>
public sealed record PublicRuntimeConfig
{
    /// <summary>Gets the Desk address.</summary>

    public string? Desk { get; init; }

    /// <summary>Gets the Catalogue address.</summary>

    public string? Catalogue { get; init; }

    /// <summary>Gets the Studio address.</summary>

    public string? Studio { get; init; }

    /// <summary>Gets the Marketing address.</summary>

    public string? Marketing { get; init; }

    /// <summary>Gets the Editorial address.</summary>

    public string? Editorial { get; init; }

    /// <summary>Gets the Brand address.</summary>

    public string? Brand { get; init; }

    /// <summary>Gets the Atlas address.</summary>

    public string? Atlas { get; init; }

    /// <summary>Gets the Wear address.</summary>

    public string? Wear { get; init; }

    /// <summary>Gets the Blog address.</summary>

    public string? Blog { get; init; }

    /// <summary>Gets the Events address.</summary>

    public string? Events { get; init; }
}
