using BrandWorkspace.Application.Foundation.Repositories;
using BrandWorkspace.Application.Status.Models;
using BrandWorkspace.Application.Status.Queries;
using BrandWorkspace.Domain.Foundation.Models;
using BrandWorkspace.Infrastructure.Foundation.Settings;
using Npgsql;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace BrandWorkspace.Infrastructure.Status.QueryHandlers;

/// <inheritdoc />
public sealed class GetSystemStatusQueryHandler(
    IFoundationRepository repository, TimeProvider time, WorkerSettings settings)
    : IQueryHandler<GetSystemStatusQuery, AppResult<BrandWorkspaceStatus>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<BrandWorkspaceStatus>> HandleAsync(GetSystemStatusQuery query, CancellationToken cancellationToken)
    {
        try
        {
            if (!await repository.IsReadyAsync(cancellationToken))
                return Unavailable();

            var heartbeat = await repository.GetLastHeartbeatAsync(cancellationToken);
            var worker = WorkerSnapshot.From(heartbeat, time.GetUtcNow(), settings.HeartbeatStaleAfter);

            return AppResult<BrandWorkspaceStatus>.Ok(new BrandWorkspaceStatus("brand-workspace", "foundation", "PostgreSQL", worker, query.Version));
        }
        catch (Exception exception) when (exception is NpgsqlException or TimeoutException)
        {
            return Unavailable();
        }
    }

    private static AppResult<BrandWorkspaceStatus> Unavailable() =>
        AppResult<BrandWorkspaceStatus>.Fail(AppError.Of(AppErrorType.ExternalUnavailable, "The foundation store is unavailable."));
}
