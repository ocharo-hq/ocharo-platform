using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get event image for the current organization.</summary>
/// <param name="OrganizationId">The organization the request was admitted for.</param>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="EventId">The event.</param>
/// <param name="Index">The image's position in the event's <c>facts.images</c>.</param>
public sealed record GetEventImageQuery(Guid OrganizationId, string Catalog, Guid EventId, int Index)
    : IQuery<AppResult<Uri>>;
