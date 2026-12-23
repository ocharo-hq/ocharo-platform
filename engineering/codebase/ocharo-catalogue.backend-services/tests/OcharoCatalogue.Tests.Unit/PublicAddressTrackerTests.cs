using System.Net;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Catalogue.Core.Trackers;
using WoD.Sdk.Beta.Be.Web.RateLimit;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>How many addresses the public request limit keeps apart, however many ask.</summary>
public sealed class PublicAddressTrackerTests
{
    private readonly ManualClock clock = new();

    [Fact]
    public void Address_ShouldKeepItsOwnCount_AtOrdinaryTraffic()
    {
        var tracker = Create();
        var addresses = Addresses(0, PublicAddressTracker.MaximumAddressCount).ToArray();

        var first = addresses.Select(tracker.Resolve).ToArray();
        var again = addresses.Select(tracker.Resolve).ToArray();

        first.Should().Equal(addresses);
        again.Should().Equal(addresses);
    }

    [Fact]
    public void Addresses_ShouldShareAFixedNumberOfCounts_WhenVeryManyAsk()
    {
        var tracker = Create();

        var counted = Addresses(0, 300_000).Select(tracker.Resolve).ToHashSet();
        var shared = Addresses(PublicAddressTracker.MaximumAddressCount, 290_000).Select(tracker.Resolve).ToLookup(address => address);

        counted.Count.Should().BeLessThanOrEqualTo(PublicAddressTracker.MaximumAddressCount + PublicAddressTracker.SharedCount);
        shared.Count.Should().BeLessThanOrEqualTo(PublicAddressTracker.SharedCount);
        shared.Max(count => count.Count()).Should().BeLessThan(300, "71 share a count on average, so none is worn out by the others");
        counted.Should().Contain(Addresses(0, 1), "an address counted alone stays so");
    }

    [Fact]
    public void Address_ShouldBeCountedAloneAgain_InTheNextWindow()
    {
        var tracker = Create();
        _ = Addresses(0, PublicAddressTracker.MaximumAddressCount).Select(tracker.Resolve).Count(address => address is not null);
        var late = IPAddress.Parse("203.0.113.7");

        var crowded = tracker.Resolve(late);
        clock.Now += TimeSpan.FromMinutes(1);
        var next = tracker.Resolve(late);

        crowded.Should().NotBe(late);
        crowded.GetAddressBytes()[0].Should().Be(0, "no caller has an address in 0.0.0.0/8");
        tracker.Resolve(late).Should().Be(next).And.Be(late);
    }

    [Fact]
    public void Addresses_ShouldStayBounded_WhenManyAskAtOnce()
    {
        var tracker = Create();
        var counted = new System.Collections.Concurrent.ConcurrentDictionary<IPAddress, bool>();

        Parallel.ForEach(Addresses(0, 60_000), address => counted.TryAdd(tracker.Resolve(address), true));

        counted.Count.Should().BeLessThanOrEqualTo(PublicAddressTracker.MaximumAddressCount + PublicAddressTracker.SharedCount);
    }

    private PublicAddressTracker Create()
    {
        var limits = new RateLimitSettings();
        limits.Policies["public"] = new RateLimitPolicySettings { Window = TimeSpan.FromMinutes(1) };
        return new PublicAddressTracker(Options.Create(limits), clock);
    }

    private static IEnumerable<IPAddress> Addresses(int from, int count)
    {
        return Enumerable.Range(from, count).Select(number => new IPAddress([10, (byte)(number >> 16), (byte)(number >> 8), (byte)number]));
    }

    private sealed class ManualClock : TimeProvider
    {
        public TimeSpan Now { get; set; }

        public override long TimestampFrequency => TimeSpan.TicksPerSecond;

        public override long GetTimestamp() => Now.Ticks;
    }
}
