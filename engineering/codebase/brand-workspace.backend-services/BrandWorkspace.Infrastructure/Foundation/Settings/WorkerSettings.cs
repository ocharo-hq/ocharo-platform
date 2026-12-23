namespace BrandWorkspace.Infrastructure.Foundation.Settings;

/// <summary>Holds the <c>Worker</c> section: the jobs worker's heartbeat and queue cadence.</summary>
public sealed record WorkerSettings
{
    /// <summary>Holds the section name.</summary>
    public const string SectionName = "Worker";

    /// <summary>Gets how often the worker records its heartbeat.</summary>
    public TimeSpan HeartbeatInterval { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>Gets how old the latest heartbeat may be while the worker still reads healthy.</summary>
    public TimeSpan HeartbeatStaleAfter { get; init; } = TimeSpan.FromSeconds(30);

    /// <summary>Gets how long a silent worker's heartbeat row is kept.</summary>
    public TimeSpan HeartbeatRetention { get; init; } = TimeSpan.FromDays(1);

    /// <summary>Gets how often the job queue is polled.</summary>
    public TimeSpan QueuePollInterval { get; init; } = TimeSpan.FromSeconds(1);

    /// <summary>Gets how many jobs run at once.</summary>
    public int WorkerCount { get; init; } = 1;
}
