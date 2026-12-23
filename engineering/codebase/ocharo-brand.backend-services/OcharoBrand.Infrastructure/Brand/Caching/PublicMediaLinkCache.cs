using System.Collections.Concurrent;
using OcharoBrand.Application.Brand.Models;

namespace OcharoBrand.Infrastructure.Brand.Caching;

/// <summary>Keeps the WoD Files links of public images for as long as a client may keep the redirect.</summary>
/// <remarks>A link's <see cref="MediaContent.LinkLifetime"/> outlives the time kept here plus the client's.</remarks>
public sealed class PublicMediaLinkCache(TimeProvider time)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(MediaContent.RedirectMaxAgeSeconds);

    private readonly ConcurrentDictionary<(string Sha256, bool Preview), (MediaContent Link, DateTimeOffset ExpiresAt)> links = new();

    /// <summary>Gets an image's kept link; none once it expired.</summary>
    public MediaContent? Get(string sha256, bool preview)
    {
        return links.TryGetValue((sha256, preview), out var kept) && kept.ExpiresAt > time.GetUtcNow() ? kept.Link : null;
    }

    /// <summary>Keeps an image's link; bytes read from the local folder are never kept.</summary>
    public void Keep(string sha256, bool preview, MediaContent content)
    {
        if (content.Location is not null)
            links[(sha256, preview)] = (content, time.GetUtcNow() + Lifetime);
    }
}
