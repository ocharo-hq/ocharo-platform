using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Application.Brand.Commands;

/// <summary>Represents a command to cancel a scheduled appearance.</summary>
public sealed record AppearanceCancelCommand : ICommand<AppResult<AppearanceModel>>
{
    /// <summary>Gets the appearance to cancel.</summary>
    public required string Id { get; init; }

    /// <summary>Gets the revision the editor opened.</summary>
    public int? ExpectedRevision { get; init; }

    /// <summary>Gets the person who asked for the change; none for the seed.</summary>
    public BrandActor? Actor { get; init; }
}
