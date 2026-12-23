using OcharoCatalogue.Application.Catalogue.Collections.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Collections.Queries;

/// <summary>Represents a query to get every deleted collection, the latest deletion first.</summary>
public sealed record DeletedCollectionGetAllQuery : IQuery<AppResult<IReadOnlyList<DeletedCollection>>>;
