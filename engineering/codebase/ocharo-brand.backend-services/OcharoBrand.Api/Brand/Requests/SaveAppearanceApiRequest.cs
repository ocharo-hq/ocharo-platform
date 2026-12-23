using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Domain.Brand;

namespace OcharoBrand.Api.Brand.Requests;

/// <summary>Represents the save-appearance request body.</summary>
public sealed record SaveAppearanceApiRequest
{
    /// <summary>Gets the appearance to change; none schedules a new one.</summary>
    public string? Id { get; init; }

    /// <summary>Gets the revision the editor opened; required with <see cref="Id"/>, ignored without it.</summary>
    public int? ExpectedRevision { get; init; }

    /// <summary>Gets the appearance's name.</summary>
    public required string Name { get; init; }

    /// <summary>Gets when the appearance starts.</summary>
    public DateTimeOffset StartsAt { get; init; }

    /// <summary>Gets when the appearance ends.</summary>
    public DateTimeOffset EndsAt { get; init; }

    /// <summary>Gets the slot → logo version overrides during the window.</summary>
    public IReadOnlyDictionary<string, string>? Overrides { get; init; }

    /// <summary>Gets the accent colour during the window.</summary>
    public string? AccentHex { get; init; }

    /// <summary>Gets the editor's note.</summary>
    public string? Note { get; init; }

    /// <summary>Gets the event badge's label.</summary>
    public string? LinkLabel { get; init; }

    /// <summary>Gets the event badge's https destination.</summary>
    public string? LinkUrl { get; init; }
}

/// <summary>Maps an appearance body to its save command.</summary>
internal static class SaveAppearanceApiRequestExtensions
{
    internal static AppearanceSaveCommand ToCommand(this SaveAppearanceApiRequest request, BrandActor? actor)
    {
        return new AppearanceSaveCommand
        {
            Id = request.Id,
            ExpectedRevision = request.ExpectedRevision,
            Name = request.Name,
            StartsAt = request.StartsAt,
            EndsAt = request.EndsAt,
            Overrides = request.Overrides ?? new Dictionary<string, string>(),
            AccentHex = request.AccentHex,
            Note = request.Note,
            LinkLabel = request.LinkLabel,
            LinkUrl = request.LinkUrl,
            Actor = actor,
        };
    }
}
