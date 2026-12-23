using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Queries;

/// <summary>Represents a query to get every product release, newest first.</summary>
public sealed record ProductReleaseGetAllQuery : IQuery<AppResult<IReadOnlyList<ProductReleaseSummary>>>;
