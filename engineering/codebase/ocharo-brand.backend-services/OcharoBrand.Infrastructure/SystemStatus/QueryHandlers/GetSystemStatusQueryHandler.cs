using OcharoBrand.Application.SystemStatus.Models;
using OcharoBrand.Application.SystemStatus.Queries;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.SystemStatus.QueryHandlers;

/// <inheritdoc />
public sealed class GetSystemStatusQueryHandler : IQueryHandler<GetSystemStatusQuery, AppResult<ServiceStatus>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<ServiceStatus>> HandleAsync(GetSystemStatusQuery query, CancellationToken cancellationToken)
    {
        var status = new ServiceStatus("OcharoBrand", "live", query.Version);

        return ValueTask.FromResult(AppResult<ServiceStatus>.Ok(status));
    }
}
