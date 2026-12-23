using OcharoBrand.Application.Brand.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Application.Brand.Queries;

/// <summary>Represents a query to get one page of releases with their changes, newest first.</summary>
public sealed record ReleaseGetAllQuery : IQuery<AppResult<IReadOnlyList<ReleaseSummary>>>
{
    /// <summary>Gets the version the page ends before; none starts at the newest.</summary>
    public int? Before { get; init; }
}
