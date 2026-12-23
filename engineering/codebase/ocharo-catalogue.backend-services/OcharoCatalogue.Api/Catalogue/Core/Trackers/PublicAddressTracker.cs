using System.Collections.Concurrent;
using System.Net;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Configurations;
using WoD.Sdk.Beta.Be.Web.RateLimit;

namespace OcharoCatalogue.Api.Catalogue.Core.Trackers;

/// <summary>Tracks the addresses the public limit counts apart; past a fixed number the rest share.</summary>
/// <remarks>The limiter keeps memory for each address; the numbers are in <c>OcharoCatalogue.Api.md</c>.</remarks>
public sealed class PublicAddressTracker(IOptions<RateLimitSettings> limits, TimeProvider timeProvider)
{
    /// <summary>Holds how many addresses are counted apart in one window of the limit.</summary>
    public const int MaximumAddressCount = 10_000;

    /// <summary>Holds how many counts the addresses past that share.</summary>
    public const int SharedCount = 4_096;

    private readonly TimeSpan window = limits.Value.Policies[HostConfiguration.PublicRateLimitPolicy].Window;
    private TrackedWindow current = new(timeProvider.GetTimestamp());

    /// <summary>Gets the address a caller is counted under: its own, or one it shares.</summary>
    /// <param name="address">The caller's address.</param>
    public IPAddress Resolve(IPAddress address)
    {
        var tracked = GetCurrent();
        if (tracked.Addresses.ContainsKey(address))
        {
            return address;
        }

        if (Volatile.Read(ref tracked.Count) >= MaximumAddressCount
            || Interlocked.Increment(ref tracked.Count) > MaximumAddressCount)
        {
            return ToShared(address);
        }

        tracked.Addresses.TryAdd(address, true);
        return address;
    }

    private TrackedWindow GetCurrent()
    {
        var tracked = Volatile.Read(ref current);
        if (timeProvider.GetElapsedTime(tracked.StartedAt) < window)
        {
            return tracked;
        }

        // One request starts the next window; those beside it read what it left.
        Interlocked.CompareExchange(ref current, new TrackedWindow(timeProvider.GetTimestamp()), tracked);
        return Volatile.Read(ref current);
    }

    // In 0.0.0.0/8, which no caller has. The hash is seeded per process, so nobody can aim at another's count.
    private static IPAddress ToShared(IPAddress address)
    {
        var hash = new HashCode();
        hash.AddBytes(address.GetAddressBytes());
        var place = (uint)hash.ToHashCode() % SharedCount;
        return new IPAddress([0, 0, (byte)(place >> 8), (byte)place]);
    }

    private sealed class TrackedWindow(long startedAt)
    {
        public int Count;

        public ConcurrentDictionary<IPAddress, bool> Addresses { get; } = new();

        public long StartedAt { get; } = startedAt;
    }
}
