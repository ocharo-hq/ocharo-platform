using OcharoBrand.Application.Brand.Models;

namespace OcharoBrand.Infrastructure.Brand.Caching;

/// <summary>Keeps this replica's latest public kit until it expires or a brand write clears it.</summary>
public sealed class PublicKitCache(TimeProvider time) : IDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly Lock sync = new();
    private PublicKitSnapshot? current;
    private int generation;

    /// <summary>Gets the kept snapshot, or reads one; readers that arrive together share one read.</summary>
    public async Task<PublicKitSnapshot?> GetAsync(Func<CancellationToken, Task<PublicKitSnapshot?>> load, CancellationToken ct)
    {
        if (Fresh() is { } kept) return kept;
        await gate.WaitAsync(ct);
        try
        {
            if (Fresh() is { } shared) return shared;
            int started;
            lock (sync) started = generation;
            var snapshot = await load(ct);
            // A write during the read clears first, so a snapshot from before it is answered once and never kept.
            lock (sync)
                if (started == generation) current = snapshot;
            return snapshot;
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>Drops the kept snapshot, so the next read sees the write that just finished.</summary>
    public void Clear()
    {
        lock (sync)
        {
            generation++;
            current = null;
        }
    }

    /// <inheritdoc />
    public void Dispose() => gate.Dispose();

    private PublicKitSnapshot? Fresh()
    {
        lock (sync)
            return current is { } snapshot && snapshot.ExpiresAt > time.GetUtcNow() ? snapshot : null;
    }
}
