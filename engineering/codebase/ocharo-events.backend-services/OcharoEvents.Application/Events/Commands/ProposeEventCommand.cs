using WoW.Two.Sdk.Beta.Be.Events.CatalogEvents;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries propose event for the current organization.</summary>
public sealed record ProposeEventCommand(string Catalog, EventSpec Spec)
    : ICommand<AppResult<EventModel>>;
