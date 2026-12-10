using OcharoEvents.Application.Access.Models;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Commands;

/// <summary>Carries the request to remove the caller's saved event filters.</summary>
public sealed record DeleteEventsFiltersCommand(OrganizationAccess Access) : ICommand<AppResult<Unit>>;
