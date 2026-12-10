using WoW.Two.Sdk.Beta.Be.Events.Tracking;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get tracked event for the current organization.</summary>
public sealed record GetTrackedEventQuery(string Catalog, Guid EventId)
    : IQuery<AppResult<TrackedEventModel>>;
