using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Application.Brand.Commands;

/// <summary>Represents a command to schedule an appearance, or to change a scheduled one.</summary>
public sealed record AppearanceSaveCommand : ICommand<AppResult<AppearanceModel>>
{
    /// <summary>Gets the appearance to change; none schedules a new one.</summary>
    public string? Id { get; init; }

    /// <summary>Gets the revision the editor opened; none for a new appearance.</summary>
    public int? ExpectedRevision { get; init; }

    /// <summary>Gets the appearance's name.</summary>
    public string? Name { get; init; }

    /// <summary>Gets when the appearance starts, cut to the microsecond the store keeps.</summary>
    public DateTimeOffset StartsAt { get; init => field = CutToMicroseconds(value); }

    /// <summary>Gets when the appearance ends, cut to the microsecond the store keeps.</summary>
    public DateTimeOffset EndsAt { get; init => field = CutToMicroseconds(value); }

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

    /// <summary>Gets the person who asked for the change; none for the seed.</summary>
    public BrandActor? Actor { get; init; }

    private static DateTimeOffset CutToMicroseconds(DateTimeOffset at) => at.AddTicks(-(at.Ticks % TimeSpan.TicksPerMicrosecond));
}
