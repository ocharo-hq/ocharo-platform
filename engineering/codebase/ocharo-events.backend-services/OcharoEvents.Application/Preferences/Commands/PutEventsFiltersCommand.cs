using OcharoEvents.Application.Access.Models;
using OcharoEvents.Application.Preferences.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Preferences.Commands;

/// <summary>Carries the requested replacement for the caller's event filters.</summary>
/// <param name="Access">The signed-in person and organization.</param>
/// <param name="Body">The save request's UTF-8 body.</param>
public sealed record PutEventsFiltersCommand(OrganizationAccess Access, ReadOnlyMemory<byte> Body)
    : ICommand<AppResult<SavedEventsFiltersModel>>;
