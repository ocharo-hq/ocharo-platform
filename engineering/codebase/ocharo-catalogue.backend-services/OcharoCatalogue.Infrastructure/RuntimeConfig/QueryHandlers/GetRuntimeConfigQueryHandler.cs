using OcharoCatalogue.Application.RuntimeConfig.Queries;
using OcharoCatalogue.Infrastructure.RuntimeConfig.Settings;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.RuntimeConfig.QueryHandlers;

/// <inheritdoc />
public sealed class GetRuntimeConfigQueryHandler(OcharoAppsSettings apps)
    : IQueryHandler<GetRuntimeConfigQuery, AppResult<IReadOnlyDictionary<string, string>>>
{
    /// <inheritdoc />
    public ValueTask<AppResult<IReadOnlyDictionary<string, string>>> HandleAsync(GetRuntimeConfigQuery query, CancellationToken cancellationToken)
    {
        return ValueTask.FromResult(AppResult<IReadOnlyDictionary<string, string>>.Ok(apps.ToRuntimeConfig()));
    }
}
