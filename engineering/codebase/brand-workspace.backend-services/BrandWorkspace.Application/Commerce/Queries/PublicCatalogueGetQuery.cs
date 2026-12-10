using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Application.Commerce.Queries;

/// <summary>Represents a query to get a released brand's public catalogue in one language.</summary>
public sealed record PublicCatalogueGetQuery : IQuery<AppResult<object>>
{
    /// <summary>Gets the brand's public slug.</summary>
    public required string Slug { get; init; }

    /// <summary>Gets the catalogue's content language.</summary>
    public required string Locale { get; init; }

    /// <summary>Gets the release to read; the latest when absent.</summary>
    public Guid? Release { get; init; }
}
