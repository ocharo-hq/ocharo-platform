using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.CommandHandlers;

/// <summary>Handles <see cref="DeleteTrackingCommand"/>.</summary>
public sealed class DeleteTrackingCommandHandler(EventsApiService events)
    : ICommandHandler<DeleteTrackingCommand, AppResult<TrackingModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackingModel>> HandleAsync(DeleteTrackingCommand request, CancellationToken ct)
    {
        if (request.ExpectedRevision is not { } revision)
        {
            return AppResult<TrackingModel>.Fail(OcharoEventsErrors.Invalid("expectedRevision: required."));
        }

        return (await events.DeleteTrackingAsync(request.Catalog, request.EventId, revision, ct)).ToAppResult();
    }
}
