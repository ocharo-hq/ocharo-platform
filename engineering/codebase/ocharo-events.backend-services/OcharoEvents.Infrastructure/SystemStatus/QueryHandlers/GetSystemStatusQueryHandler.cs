using OcharoEvents.Application.SystemStatus.Models;
using OcharoEvents.Application.SystemStatus.Queries;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.SystemStatus.QueryHandlers;

/// <summary>Handles <see cref="GetSystemStatusQuery"/>.</summary>
public sealed class GetSystemStatusQueryHandler : IQueryHandler<GetSystemStatusQuery, AppResult<ServiceStatus>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<ServiceStatus>> HandleAsync(GetSystemStatusQuery query, CancellationToken cancellationToken)
    {
        var status = new ServiceStatus("OcharoEvents", "live", query.Version);

        return ValueTask.FromResult(AppResult<ServiceStatus>.Ok(status));
    }
}
