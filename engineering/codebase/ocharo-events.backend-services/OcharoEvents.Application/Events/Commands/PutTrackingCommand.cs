using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries put tracking for the current organization.</summary>
public sealed record PutTrackingCommand(string Catalog, Guid EventId, TrackingSpec Spec)
    : ICommand<AppResult<TrackingModel>>;
