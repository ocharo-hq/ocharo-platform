using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Queries;

/// <summary>Requests the caller's saved event filters.</summary>
/// <param name="Access">The signed-in person and organization.</param>
public sealed record GetEventsFiltersQuery(OrganizationAccess Access) : IQuery<AppResult<EventsFiltersSnapshot>>;
