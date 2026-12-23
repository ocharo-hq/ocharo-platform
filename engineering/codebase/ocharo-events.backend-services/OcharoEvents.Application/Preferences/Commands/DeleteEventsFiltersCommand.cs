using OcharoEvents.Application.Access.Models;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Commands;

/// <summary>Carries the request to remove the caller's saved event filters.</summary>
/// <param name="Access">The signed-in person and organization.</param>
public sealed record DeleteEventsFiltersCommand(OrganizationAccess Access) : ICommand<AppResult<Unit>>;
