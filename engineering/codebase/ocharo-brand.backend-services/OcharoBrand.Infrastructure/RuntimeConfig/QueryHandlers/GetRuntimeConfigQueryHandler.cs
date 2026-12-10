using OcharoBrand.Application.RuntimeConfig.Models;
using OcharoBrand.Application.RuntimeConfig.Queries;
using OcharoBrand.Infrastructure.RuntimeConfig.Settings;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.RuntimeConfig.QueryHandlers;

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
