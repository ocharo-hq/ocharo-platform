using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.CommandHandlers;

/// <summary>Handles <see cref="ProposeEventCommand"/>.</summary>
public sealed class ProposeEventCommandHandler(EventsApiService events)
    : ICommandHandler<ProposeEventCommand, AppResult<EventModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<EventModel>> HandleAsync(ProposeEventCommand request, CancellationToken ct)
    {
        return (await events.ProposeEventAsync(request.Catalog, request.Spec, ct)).ToAppResult();
    }
}
