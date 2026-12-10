using OcharoCatalogue.Application.SystemStatus.Models;
using OcharoCatalogue.Application.SystemStatus.Queries;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.SystemStatus.QueryHandlers;

/// <inheritdoc />
public sealed class GetSystemStatusQueryHandler : IQueryHandler<GetSystemStatusQuery, AppResult<ServiceStatus>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<ServiceStatus>> HandleAsync(GetSystemStatusQuery query, CancellationToken cancellationToken)
    {
        var status = new ServiceStatus("OcharoCatalogue", "live", query.Version);

        return ValueTask.FromResult(AppResult<ServiceStatus>.Ok(status));
    }
}
