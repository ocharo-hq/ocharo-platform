using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get tracking facets for the current organization.</summary>
public sealed record GetTrackingFacetsQuery(string Catalog, Result<TrackingQuery> Criteria)
    : IQuery<AppResult<TrackingFacetsModel>>;
