using OcharoBrand.Application.Brand.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Application.Brand.Queries;

/// <summary>Represents a query to get one page of saved draft revisions, newest first.</summary>
public sealed record RevisionGetAllQuery : IQuery<AppResult<IReadOnlyList<RevisionSummary>>>
{
    /// <summary>Gets the revision the page ends before; none starts at the newest.</summary>
    public int? Before { get; init; }
}
