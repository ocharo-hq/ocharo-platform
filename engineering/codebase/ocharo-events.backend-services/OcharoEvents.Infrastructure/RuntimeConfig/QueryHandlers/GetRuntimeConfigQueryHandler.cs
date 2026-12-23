using OcharoEvents.Application.RuntimeConfig.Models;
using OcharoEvents.Application.RuntimeConfig.Queries;
using OcharoEvents.Infrastructure.RuntimeConfig.Settings;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.RuntimeConfig.QueryHandlers;

/// <summary>Handles <see cref="GetRuntimeConfigQuery"/>.</summary>
public sealed class GetRuntimeConfigQueryHandler(OcharoAppsSettings apps)
    : IQueryHandler<GetRuntimeConfigQuery, AppResult<PublicRuntimeConfig>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<PublicRuntimeConfig>> HandleAsync(GetRuntimeConfigQuery query, CancellationToken cancellationToken)
    {
        return ValueTask.FromResult(AppResult<PublicRuntimeConfig>.Ok(apps.ToRuntimeConfig()));
    }
}
