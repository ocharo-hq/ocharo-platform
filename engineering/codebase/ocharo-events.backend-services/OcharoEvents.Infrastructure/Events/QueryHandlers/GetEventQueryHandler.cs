using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetEventQuery"/>.</summary>
public sealed class GetEventQueryHandler(EventsApiService events) : IQueryHandler<GetEventQuery, AppResult<EventModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<EventModel>> HandleAsync(GetEventQuery request, CancellationToken ct)
    {
        return (await events.GetEventAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }
}
