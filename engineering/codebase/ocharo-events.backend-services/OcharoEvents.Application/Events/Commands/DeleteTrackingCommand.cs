using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries delete tracking for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="EventId">The event.</param>
/// <param name="ExpectedRevision">The revision the page read; required.</param>
public sealed record DeleteTrackingCommand(string Catalog, Guid EventId, int? ExpectedRevision)
    : ICommand<AppResult<TrackingModel>>;
