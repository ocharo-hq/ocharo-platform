using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Files.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Application.Preparation.Queries;

/// <summary>Represents a query to open a preparation image's thumbnail.</summary>
public sealed record PreparationThumbnailOpenQuery : IQuery<AppResult<StoredContent>>
{
    /// <summary>Gets the caller's resolved organization membership.</summary>
    public required OrganizationAccess Access { get; init; }

    /// <summary>Gets the image.</summary>
    public required Guid MediaId { get; init; }
}
