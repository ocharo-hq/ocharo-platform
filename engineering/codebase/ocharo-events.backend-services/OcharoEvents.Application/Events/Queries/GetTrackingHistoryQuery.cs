using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get tracking history for the current organization.</summary>
public sealed record GetTrackingHistoryQuery(string Catalog, Guid EventId)
    : IQuery<AppResult<IReadOnlyList<TrackingHistoryEntryModel>>>;
