using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Commands;

/// <summary>Carries the requested replacement for the caller's event filters.</summary>
public sealed record PutEventsFiltersCommand(OrganizationAccess Access, ReadOnlyMemory<byte> Body)
    : ICommand<AppResult<SavedEventsFiltersModel>>;
