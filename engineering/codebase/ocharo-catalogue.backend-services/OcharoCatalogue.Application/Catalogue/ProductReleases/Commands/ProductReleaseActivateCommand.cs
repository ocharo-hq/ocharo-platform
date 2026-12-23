using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Commands;

/// <summary>Represents a command to put an older product release back, as a new release that shows the same.</summary>
public sealed record ProductReleaseActivateCommand : ICommand<AppResult<ProductReleaseSummary>>
{
    /// <summary>Gets the older release's id.</summary>
    public required Guid Id { get; init; }

    /// <summary>Gets what the person agreed to.</summary>
    public required ProductReleaseApproval Approval { get; init; }
}
