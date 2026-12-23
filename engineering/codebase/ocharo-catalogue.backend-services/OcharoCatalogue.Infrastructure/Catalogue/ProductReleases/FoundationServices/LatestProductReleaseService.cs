using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Caches;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the newest product release: the public feed's only source.</summary>
public sealed class LatestProductReleaseService(IProductReleaseRepository releases, ProductReleaseCache cache)
{
    /// <summary>Finds the newest release with its content, live or withdrawn; null before the first one.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<LatestProductRelease?> FindAsync(CancellationToken ct)
    {
        if (await releases.FindLatestAsync(ct) is not { } release)
        {
            return null;
        }

        var snapshot = await cache.GetSnapshotAsync(
            release.Id,
            async token => await releases.FindSnapshotAsync(release.Id, token)
                ?? throw new InvalidOperationException($"Product release {release.Revision}, the newest, is empty."),
            ct);
        return new LatestProductRelease(release, snapshot);
    }
}
