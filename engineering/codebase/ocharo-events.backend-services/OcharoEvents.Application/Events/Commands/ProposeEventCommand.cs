using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries propose event for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Spec">The proposed event.</param>
public sealed record ProposeEventCommand(string Catalog, EventSpec Spec)
    : ICommand<AppResult<EventModel>>;
