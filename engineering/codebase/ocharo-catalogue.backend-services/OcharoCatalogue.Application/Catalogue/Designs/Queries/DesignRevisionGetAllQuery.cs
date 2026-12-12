using OcharoCatalogue.Application.Catalogue.Designs.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Designs.Queries;

/// <summary>Represents a query to get a design's saved revisions, newest first.</summary>
public sealed record DesignRevisionGetAllQuery : IQuery<AppResult<IReadOnlyList<DesignRevisionSummary>>>
{
    /// <summary>Gets the design id.</summary>
    public required Guid Id { get; init; }
}
