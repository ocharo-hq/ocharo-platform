using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.CommandHandlers;

/// <summary>Handles <see cref="PutTrackingCommand"/>.</summary>
public sealed class PutTrackingCommandHandler(EventsApiService events)
    : ICommandHandler<PutTrackingCommand, AppResult<TrackingModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackingModel>> HandleAsync(PutTrackingCommand request, CancellationToken ct)
    {
        return (await events.PutTrackingAsync(request.Catalog, request.EventId, request.Spec, ct)).ToAppResult();
    }
}
