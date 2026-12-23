using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Queries;

/// <summary>Represents a query to get one prepared release of a design, published or not.</summary>
public sealed record ReleaseGetByIdQuery : IQuery<AppResult<CataloguePreparedRelease>>
{
    /// <summary>Gets the design id.</summary>
    public required Guid DesignId { get; init; }

    /// <summary>Gets the release id.</summary>
    public required Guid ReleaseId { get; init; }
}
