using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Enums;

namespace OcharoBrand.Application.Brand.Models;

/// <summary>Represents an appearance with its revision and the people behind it.</summary>
public sealed record AppearanceModel
{
    /// <summary>Gets the appearance's id.</summary>
    public required string Id { get; init; }

    /// <summary>Gets the revision a save or a cancel must name.</summary>
    public required int Revision { get; init; }

    /// <summary>Gets the appearance's name.</summary>
    public required string Name { get; init; }

    /// <summary>Gets when the appearance starts.</summary>
    public required DateTimeOffset StartsAt { get; init; }

    /// <summary>Gets when the appearance ends.</summary>
    public required DateTimeOffset EndsAt { get; init; }

    /// <summary>Gets the appearance's status.</summary>
    public required AppearanceStatus Status { get; init; }

    /// <summary>Gets the slot → logo version overrides during the window.</summary>
    public required IReadOnlyDictionary<string, string> Overrides { get; init; }

    /// <summary>Gets the accent colour during the window.</summary>
    public string? AccentHex { get; init; }

    /// <summary>Gets the editor's note.</summary>
    public string? Note { get; init; }

    /// <summary>Gets the event badge's label.</summary>
    public string? LinkLabel { get; init; }

    /// <summary>Gets the event badge's https destination.</summary>
    public string? LinkUrl { get; init; }

    /// <summary>Gets the person who scheduled the appearance; none for one from before actors were kept.</summary>
    public BrandActor? ScheduledBy { get; init; }

    /// <summary>Gets when the appearance was last saved or cancelled.</summary>
    public DateTimeOffset? UpdatedAt { get; init; }

    /// <summary>Gets the person who last saved or cancelled the appearance.</summary>
    public BrandActor? UpdatedBy { get; init; }
}
