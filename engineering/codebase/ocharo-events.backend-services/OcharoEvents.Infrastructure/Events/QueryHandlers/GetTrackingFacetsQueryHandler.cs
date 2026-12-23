using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetTrackingFacetsQuery"/>.</summary>
public sealed class GetTrackingFacetsQueryHandler(EventsApiService events)
    : IQueryHandler<GetTrackingFacetsQuery, AppResult<TrackingFacetsModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<TrackingFacetsModel>> HandleAsync(
        GetTrackingFacetsQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<TrackingQuery>.Failure failure)
        {
            return AppResult<TrackingFacetsModel>.Fail(failure.Error);
        }

        var criteria = ((Result<TrackingQuery>.Success)request.Criteria).Value;
        return (await events.GetTrackingFacetsAsync(request.Catalog, criteria, ct)).ToAppResult();
    }
}
