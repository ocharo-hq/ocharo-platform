using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Foundation.Paging.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;

/// <summary>Represents a query to get one page of the product releases, newest first.</summary>
public sealed record ProductReleaseGetAllQuery : IQuery<AppResult<ProductReleasePage>>
{
    /// <summary>Gets the page to read.</summary>
    public required IndexedPaginationModel Page { get; init; }
}
