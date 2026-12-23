using OcharoCatalogue.Application.Catalogue.Media.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.Media.Queries;

/// <summary>Represents a query to read a stored image's original bytes.</summary>
public sealed record MediaContentGetQuery : IQuery<AppResult<MediaFile>>
{
    /// <summary>Gets the image's SHA-256.</summary>
    public required string Sha256 { get; init; }
}
