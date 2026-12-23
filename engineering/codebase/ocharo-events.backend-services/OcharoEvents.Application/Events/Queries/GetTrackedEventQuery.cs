using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get tracked event for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="EventId">The event.</param>
public sealed record GetTrackedEventQuery(string Catalog, Guid EventId)
    : IQuery<AppResult<TrackedEventModel>>;
