using System.Collections.Concurrent;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Urls;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Repositories;

/// <summary>Stores the signed links WoD Files issued, in memory, while each has time left to follow.</summary>
/// <remarks>Register one per host, so every request reuses the same links.</remarks>
public sealed class FileLinkRepository
{
    private readonly ConcurrentDictionary<(FileId Id, int? Width, FileDisposition Disposition), SignedFileUrl>
        links = [];

    /// <summary>Finds a link that still has time left; null when Files has to issue one.</summary>
    /// <param name="id">The file.</param>
    /// <param name="spec">The link asked for.</param>
    /// <param name="now">The current time.</param>
    public Uri? Find(
        FileId id,
        UrlSpec spec,
        DateTimeOffset now)
    {
        return links.TryGetValue((id, spec.Width, spec.Disposition), out var link) && IsReusable(link, now)
            ? link.Url
            : null;
    }

    /// <summary>Saves an issued link over the one it replaces.</summary>
    /// <param name="id">The file.</param>
    /// <param name="spec">The link asked for.</param>
    /// <param name="link">The link Files issued.</param>
    /// <param name="now">The current time.</param>
    public void Save(
        FileId id,
        UrlSpec spec,
        SignedFileUrl link,
        DateTimeOffset now)
    {
        if (links.Count >= MediaLimits.MaximumLinks)
        {
            Trim(now);
        }

        links[(id, spec.Width, spec.Disposition)] = link;
    }

    private static bool IsReusable(SignedFileUrl link, DateTimeOffset now)
    {
        return link.ExpiresAtUtc - now > MediaLimits.LinkReserve;
    }

    private void Trim(DateTimeOffset now)
    {
        foreach (var (key, link) in links)
        {
            if (!IsReusable(link, now))
            {
                links.TryRemove(key, out _);
            }
        }

        if (links.Count >= MediaLimits.MaximumLinks)
        {
            links.Clear();
        }
    }
}
