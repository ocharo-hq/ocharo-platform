using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;

/// <summary>Represents a command to withdraw the live product release, which empties the public feed.</summary>
public sealed record ProductReleaseWithdrawCommand : ICommand<AppResult<ProductReleaseSummary>>
{
    /// <summary>Gets the release id.</summary>
    public required Guid Id { get; init; }

    /// <summary>Gets why the release is withdrawn.</summary>
    public required string? Reason { get; init; }
}
