using OcharoCatalogue.Application.Catalogue.Collections.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Collections.Queries;

/// <summary>Represents a query to get every collection in catalogue order.</summary>
public sealed record CollectionGetAllQuery : IQuery<AppResult<IReadOnlyList<CollectionDetail>>>;
