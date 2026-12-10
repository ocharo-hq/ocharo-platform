using OcharoEvents.Application.RuntimeConfig.Models;
using OcharoEvents.Application.RuntimeConfig.Queries;
using OcharoEvents.Infrastructure.RuntimeConfig.Settings;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.RuntimeConfig.QueryHandlers;

/// <inheritdoc />
public sealed class GetRuntimeConfigQueryHandler(OcharoAppsSettings apps)
    : IQueryHandler<GetRuntimeConfigQuery, AppResult<PublicRuntimeConfig>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<PublicRuntimeConfig>> HandleAsync(GetRuntimeConfigQuery query, CancellationToken cancellationToken)
    {
        return ValueTask.FromResult(AppResult<PublicRuntimeConfig>.Ok(apps.ToRuntimeConfig()));
    }
}
