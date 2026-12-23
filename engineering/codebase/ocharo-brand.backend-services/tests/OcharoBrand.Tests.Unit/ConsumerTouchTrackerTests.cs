using OcharoBrand.Infrastructure.Brand.Caching;

namespace OcharoBrand.Tests.Unit;

/// <summary>B5: an app's read is recorded when its release changed or a minute passed.</summary>
public sealed class ConsumerTouchTrackerTests
{
    [Fact]
    public void TryClaim_ShouldClaimTheFirstTheChangedAndTheMinuteOldRead()
    {
        var time = new ManualTime();
        var tracker = new ConsumerTouchTracker(time);

        var first = tracker.TryClaim("blog", 1);
        var same = tracker.TryClaim("blog", 1);
        var otherApp = tracker.TryClaim("catalogue", 1);
        var changed = tracker.TryClaim("blog", 2);
        time.Advance(TimeSpan.FromSeconds(61));
        var later = tracker.TryClaim("blog", 2);

        (first, same, otherApp, changed, later).Should().Be((true, false, true, true, true));
    }

    [Fact]
    public void TryClaim_ShouldLetOneThrough_WhenReadsArriveTogether()
    {
        var tracker = new ConsumerTouchTracker(new ManualTime());
        var claims = 0;

        Parallel.For(0, 200, _ => { if (tracker.TryClaim("blog", 1)) Interlocked.Increment(ref claims); });

        claims.Should().Be(1);
    }
}
