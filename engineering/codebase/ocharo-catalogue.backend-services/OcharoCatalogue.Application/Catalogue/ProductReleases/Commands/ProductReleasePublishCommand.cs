using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;

/// <summary>Represents a command to publish the products, prices and collections as they are saved now.</summary>
public sealed record ProductReleasePublishCommand : ICommand<AppResult<ProductReleaseSummary>>
{
    /// <summary>Gets what the person agreed to.</summary>
    public required ProductReleaseApproval Approval { get; init; }
}
