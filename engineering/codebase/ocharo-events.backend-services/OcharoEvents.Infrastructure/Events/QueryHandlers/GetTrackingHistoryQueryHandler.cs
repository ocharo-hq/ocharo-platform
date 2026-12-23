using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetTrackingHistoryQuery"/>.</summary>
public sealed class GetTrackingHistoryQueryHandler(EventsApiService events)
    : IQueryHandler<GetTrackingHistoryQuery, AppResult<IReadOnlyList<TrackingHistoryEntryModel>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<TrackingHistoryEntryModel>>> HandleAsync(
        GetTrackingHistoryQuery request, CancellationToken ct)
    {
        return (await events.GetTrackingHistoryAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }
}
