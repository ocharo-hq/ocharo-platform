using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Enums;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Application.Brand.Commands;

/// <summary>Represents a command to mark a logo version draft or approved.</summary>
public sealed record LogoStatusSetCommand : ICommand<AppResult<LogoVersionModel>>
{
    /// <summary>Gets the logo version to mark.</summary>
    public required string VersionId { get; init; }

    /// <summary>Gets the status it takes.</summary>
    public required LogoStatus Status { get; init; }

    /// <summary>Gets the person who asked for the change; none for the seed.</summary>
    public BrandActor? Actor { get; init; }
}
