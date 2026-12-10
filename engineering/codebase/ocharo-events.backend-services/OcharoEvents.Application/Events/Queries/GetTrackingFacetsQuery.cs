using WoW.Two.Sdk.Beta.Be.Events.Tracking;
using WoW.Two.Sdk.Beta.Be.Foundation.Results;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get tracking facets for the current organization.</summary>
public sealed record GetTrackingFacetsQuery(string Catalog, Result<TrackingQuery> Criteria)
    : IQuery<AppResult<TrackingFacetsModel>>;
