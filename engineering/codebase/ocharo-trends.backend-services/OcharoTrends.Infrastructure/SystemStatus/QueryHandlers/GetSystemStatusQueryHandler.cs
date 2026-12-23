using OcharoTrends.Application.SystemStatus.Models;
using OcharoTrends.Application.SystemStatus.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.SystemStatus.QueryHandlers;

/// <summary>Handles <see cref="GetSystemStatusQuery"/>.</summary>
internal sealed class GetSystemStatusQueryHandler : IQueryHandler<GetSystemStatusQuery, AppResult<ServiceStatus>>
{
    public ValueTask<AppResult<ServiceStatus>> HandleAsync(GetSystemStatusQuery query, CancellationToken cancellationToken)
    {
        var status = new ServiceStatus("OcharoTrends", "live", query.Version);

        return ValueTask.FromResult(AppResult<ServiceStatus>.Ok(status));
    }
}
