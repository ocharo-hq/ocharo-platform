using BrandWorkspace.Application.RuntimeConfig.Models;
using BrandWorkspace.Application.RuntimeConfig.Queries;
using BrandWorkspace.Infrastructure.RuntimeConfig.Settings;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.RuntimeConfig.QueryHandlers;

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
