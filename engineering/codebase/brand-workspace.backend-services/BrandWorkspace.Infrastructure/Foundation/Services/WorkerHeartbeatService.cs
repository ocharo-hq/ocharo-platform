using BrandWorkspace.Application.Foundation.Repositories;
using BrandWorkspace.Infrastructure.Foundation.Settings;

namespace BrandWorkspace.Infrastructure.Foundation.Services;

/// <summary>Records this worker process's liveness.</summary>
public sealed class WorkerHeartbeatService(IFoundationRepository repository, WorkerSettings settings)
{
    private readonly string workerId = $"{Environment.MachineName}:{Guid.NewGuid():N}";

    /// <summary>Records one heartbeat and drops the rows of workers silent for longer than the retention.</summary>
    /// <param name="cancellationToken">Token to cancel the write.</param>
    public Task RecordAsync(CancellationToken cancellationToken) =>
        repository.RecordHeartbeatAsync(workerId, settings.HeartbeatRetention, cancellationToken);
}
