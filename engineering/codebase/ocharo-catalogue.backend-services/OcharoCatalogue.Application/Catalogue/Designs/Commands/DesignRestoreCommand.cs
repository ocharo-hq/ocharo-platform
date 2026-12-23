using OcharoCatalogue.Application.Catalogue.Designs.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Designs.Commands;

/// <summary>Represents a command to restore an archived catalogue design; it answers the restored design.</summary>
public sealed record DesignRestoreCommand : ICommand<AppResult<CatalogueDesignDetail>>
{
    /// <summary>Gets the design id.</summary>
    public required Guid Id { get; init; }

    /// <summary>Gets the archived revision the caller restores.</summary>
    public required int ExpectedRevision { get; init; }
}
