using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Queries;

/// <summary>Represents a query to get the public feed in one language: what the live product release shows.</summary>
public sealed record PublicCatalogueGetQuery : IQuery<AppResult<PublicFeed>>
{
    /// <summary>Gets the feed's content language.</summary>
    public required string Locale { get; init; }
}
