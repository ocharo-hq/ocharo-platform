using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests list tracking for the current organization.</summary>
public sealed record ListTrackingQuery(string Catalog, Result<TrackingQuery> Criteria)
    : IQuery<AppResult<TrackingPage>>;
