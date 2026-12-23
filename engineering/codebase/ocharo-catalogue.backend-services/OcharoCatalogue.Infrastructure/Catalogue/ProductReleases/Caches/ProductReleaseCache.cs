using System.Collections.Concurrent;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Caches;

/// <summary>Keeps the newest release's content and its feeds, which never change, so a read parses nothing.</summary>
/// <remarks>It holds one release. Who may see it is still asked of the database on every read.</remarks>
public sealed class ProductReleaseCache : IDisposable
{
    private readonly SemaphoreSlim reading = new(1, 1);
    private Entry? entry;

    /// <summary>Gets a release's content, read once.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="read">Reads the content from the store.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseSnapshot> GetSnapshotAsync(
        Guid id,
        Func<CancellationToken, Task<ProductReleaseSnapshot>> read,
        CancellationToken ct)
    {
        if (entry is { } known && known.Id == id)
        {
            return known.Snapshot;
        }

        // One reader at a time, so a new release is not parsed once per waiting visitor.
        await reading.WaitAsync(ct);
        try
        {
            if (entry is { } made && made.Id == id)
            {
                return made.Snapshot;
            }

            var snapshot = await read(ct);
            entry = new Entry(id, snapshot, new ConcurrentDictionary<string, PublicCatalogue>(StringComparer.Ordinal));
            return snapshot;
        }
        finally
        {
            reading.Release();
        }
    }

    /// <summary>Gets the feed of one language, mapped once while the release is the kept one.</summary>
    /// <param name="version">The feed's version; a withdrawal makes another one of the same release.</param>
    /// <param name="id">The release id.</param>
    /// <param name="locale">The feed's language.</param>
    /// <param name="map">Maps the release to the feed.</param>
    public PublicCatalogue GetFeed(
        string version,
        Guid id,
        string locale,
        Func<PublicCatalogue> map)
    {
        return entry is { } kept && kept.Id == id
            ? kept.Feeds.GetOrAdd($"{version}:{locale}", _ => map())
            : map();
    }

    /// <inheritdoc />
    public void Dispose()
    {
        reading.Dispose();
    }

    private sealed record Entry(
        Guid Id,
        ProductReleaseSnapshot Snapshot,
        ConcurrentDictionary<string, PublicCatalogue> Feeds);
}
