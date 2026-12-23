using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetTrackedEventQuery"/>.</summary>
public sealed class GetTrackedEventQueryHandler(EventsApiService events)
    : IQueryHandler<GetTrackedEventQuery, AppResult<TrackedEventModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackedEventModel>> HandleAsync(GetTrackedEventQuery request, CancellationToken ct)
    {
        return (await events.GetTrackingAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }
}
