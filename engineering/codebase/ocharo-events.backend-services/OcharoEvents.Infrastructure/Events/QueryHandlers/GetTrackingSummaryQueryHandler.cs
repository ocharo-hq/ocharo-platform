using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetTrackingSummaryQuery"/>.</summary>
public sealed class GetTrackingSummaryQueryHandler(EventsApiService events, TimeProvider time)
    : IQueryHandler<GetTrackingSummaryQuery, AppResult<TrackingSummaryModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackingSummaryModel>> HandleAsync(
        GetTrackingSummaryQuery request, CancellationToken ct)
    {
        if (request.BindingError is { } invalid)
        {
            return AppResult<TrackingSummaryModel>.Fail(invalid);
        }

        var criteria = new TrackingSummaryQuery
        {
            Today = request.Today ?? DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime),
            DeadlineKinds = request.DeadlineKinds,
        };

        return (await events.GetTrackingSummaryAsync(request.Catalog, criteria, ct)).ToAppResult();
    }
}
