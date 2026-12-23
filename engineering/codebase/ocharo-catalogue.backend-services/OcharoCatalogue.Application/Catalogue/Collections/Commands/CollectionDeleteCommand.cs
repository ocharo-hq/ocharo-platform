using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Collections.Commands;

/// <summary>Represents a command to delete a collection; it answers the deleted collection's id.</summary>
public sealed record CollectionDeleteCommand : ICommand<AppResult<string>>
{
    /// <summary>Gets the collection id.</summary>
    public required string Id { get; init; }

    /// <summary>Gets the revision the caller saw; a delete without it is refused.</summary>
    public int? ExpectedRevision { get; init; }
}
