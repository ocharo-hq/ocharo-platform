namespace BrandWorkspace.Domain.Foundation.Models;

/// <summary>Represents the latest observed worker heartbeat, not provider delivery readiness.</summary>
public sealed record WorkerSnapshot(string State, DateTimeOffset? LastSeenAtUtc)
{
    /// <summary>Classifies a heartbeat: healthy while no older than <paramref name="staleAfter"/>.</summary>
    public static WorkerSnapshot From(DateTimeOffset? lastSeenAtUtc, DateTimeOffset now, TimeSpan staleAfter) =>
        new(lastSeenAtUtc is null ? "waiting" :
            now - lastSeenAtUtc <= staleAfter && lastSeenAtUtc <= now
                ? "healthy" : "stale", lastSeenAtUtc);
}
