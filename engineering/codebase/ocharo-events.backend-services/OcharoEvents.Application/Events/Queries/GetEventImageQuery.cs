using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get event image for the current organization.</summary>
public sealed record GetEventImageQuery(string Catalog, Guid EventId, int Index)
    : IQuery<AppResult<Uri>>;
