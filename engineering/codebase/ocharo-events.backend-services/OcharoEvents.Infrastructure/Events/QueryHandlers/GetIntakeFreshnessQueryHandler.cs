using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetIntakeFreshnessQuery"/>.</summary>
public sealed class GetIntakeFreshnessQueryHandler(EventsApiService events)
    : IQueryHandler<GetIntakeFreshnessQuery, AppResult<IntakeFreshnessModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IntakeFreshnessModel>> HandleAsync(
        GetIntakeFreshnessQuery request, CancellationToken ct)
    {
        return (await events.GetIntakeFreshnessAsync(request.Catalog, ct)).ToAppResult();
    }
}
