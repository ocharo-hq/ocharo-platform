using WoW.Two.Sdk.Beta.Be.Events.CatalogEvents;
using WoW.Two.Sdk.Beta.Be.Events.Tracking;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Represents a query to get the tracking summary for the current organization.</summary>
public sealed record GetTrackingSummaryQuery : IQuery<AppResult<TrackingSummaryModel>>
{
    /// <summary>Gets the catalog to summarize.</summary>
    public required string Catalog { get; init; }

    /// <summary>Gets the requested day. Absence uses the current UTC day.</summary>
    public DateOnly? Today { get; init; }

    /// <summary>Gets the deadline kinds to include.</summary>
    public required IReadOnlyList<DeadlineKind> DeadlineKinds { get; init; }

    /// <summary>Gets the error when a supplied day or deadline kind could not be parsed.</summary>
    public AppError? BindingError { get; init; }
}
