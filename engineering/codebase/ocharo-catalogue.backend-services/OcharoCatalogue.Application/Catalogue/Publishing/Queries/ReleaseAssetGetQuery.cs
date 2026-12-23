using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Queries;

/// <summary>Represents a query to get one artifact of a design's release for a member, published or not.</summary>
public sealed record ReleaseAssetGetQuery : IQuery<AppResult<ReleaseAssetDelivery>>
{
    /// <summary>Gets the design id.</summary>
    public required Guid DesignId { get; init; }

    /// <summary>Gets the release id.</summary>
    public required Guid ReleaseId { get; init; }

    /// <summary>Gets the artifact's name, such as <c>catalogue.pdf</c>.</summary>
    public required string Asset { get; init; }

    /// <summary>Gets whether a page image's web preview is wanted rather than the artifact.</summary>
    public bool IsPreview { get; init; }
}
