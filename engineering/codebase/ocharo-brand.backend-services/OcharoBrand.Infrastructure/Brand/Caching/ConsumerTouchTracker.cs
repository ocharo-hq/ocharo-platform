using System.Collections.Concurrent;
using OcharoBrand.Application.Brand.Constants;

namespace OcharoBrand.Infrastructure.Brand.Caching;

/// <summary>Remembers each app's last recorded read, so unchanged reads cost no write.</summary>
public sealed class ConsumerTouchTracker(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, (int Release, DateTimeOffset At)> touches = new(StringComparer.Ordinal);

    /// <summary>Claims an app's read for recording: a new release, or the last one is over a minute old.</summary>
    /// <remarks>A claim holds even when its write fails, so a down store is asked once a minute per app.</remarks>
    public bool TryClaim(string app, int release)
    {
        var now = time.GetUtcNow();
        while (true)
        {
            if (!touches.TryGetValue(app, out var last))
            {
                if (touches.TryAdd(app, (release, now))) return true;
                continue;
            }

            if (last.Release == release && now - last.At <= BrandConsumerConstants.TouchInterval) return false;
            if (touches.TryUpdate(app, (release, now), last)) return true;
        }
    }
}
