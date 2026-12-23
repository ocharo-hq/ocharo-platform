using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries put tracking for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="EventId">The event.</param>
/// <param name="Spec">The tracking to store.</param>
public sealed record PutTrackingCommand(string Catalog, Guid EventId, TrackingSpec Spec)
    : ICommand<AppResult<TrackingModel>>;
