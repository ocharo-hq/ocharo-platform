using WoW.Two.Sdk.Beta.Be.Events.CatalogEvents;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get event for the current organization.</summary>
public sealed record GetEventQuery(string Catalog, Guid EventId)
    : IQuery<AppResult<EventModel>>;
