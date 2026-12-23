using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;

/// <summary>Represents a query to get what a product release would change on the public site.</summary>
public sealed record ProductReleaseChangesGetQuery : IQuery<AppResult<ProductReleaseChanges>>
{
    /// <summary>Gets the older release to put back; null for the products as they are saved now.</summary>
    public Guid? Id { get; init; }
}
