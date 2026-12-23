using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="ListTrackingQuery"/>.</summary>
public sealed class ListTrackingQueryHandler(EventsApiService events)
    : IQueryHandler<ListTrackingQuery, AppResult<TrackingPage>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackingPage>> HandleAsync(ListTrackingQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<TrackingQuery>.Failure failure)
        {
            return AppResult<TrackingPage>.Fail(failure.Error);
        }

        var criteria = ((Result<TrackingQuery>.Success)request.Criteria).Value;
        return (await events.ListTrackingAsync(request.Catalog, criteria, ct)).ToAppResult();
    }
}
