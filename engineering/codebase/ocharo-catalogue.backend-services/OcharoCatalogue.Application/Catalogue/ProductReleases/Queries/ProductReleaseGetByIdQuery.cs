using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;

/// <summary>Represents a query to get one product release with what it shows.</summary>
public sealed record ProductReleaseGetByIdQuery : IQuery<AppResult<ProductReleaseDetail>>
{
    /// <summary>Gets the release id.</summary>
    public required Guid Id { get; init; }
}
