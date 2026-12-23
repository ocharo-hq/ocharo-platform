using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Domain.Commerce.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Application.Commerce.Queries;

/// <summary>Represents a query to list a brand's releases without their snapshots.</summary>
public sealed record ReleaseGetAllQuery : IQuery<AppResult<ListPage<CommerceReleaseSummary>>>
{
    /// <summary>Gets the caller's resolved organization membership.</summary>
    public required OrganizationAccess Access { get; init; }

    /// <summary>Gets the brand.</summary>
    public required Guid BrandId { get; init; }

    /// <summary>Gets the largest number of releases to return.</summary>
    public required int Limit { get; init; }

    /// <summary>Gets the number of releases to skip.</summary>
    public required int Offset { get; init; }
}
