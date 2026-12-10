using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Queries;

/// <summary>Requests the caller's saved event filters.</summary>
public sealed record GetEventsFiltersQuery(OrganizationAccess Access) : IQuery<AppResult<EventsFiltersSnapshot>>;
