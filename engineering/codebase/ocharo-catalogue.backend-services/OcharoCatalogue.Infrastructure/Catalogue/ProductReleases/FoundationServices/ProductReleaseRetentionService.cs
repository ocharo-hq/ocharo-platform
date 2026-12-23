using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Settings;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the deletion of what old product releases show; their history stays.</summary>
public sealed partial class ProductReleaseRetentionService(
    IProductReleaseRepository releases,
    ProductReleaseSettings settings,
    TimeProvider timeProvider,
    ILogger<ProductReleaseRetentionService> logger)
{
    /// <summary>Deletes the content of every release the settings no longer keep.</summary>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task SweepAsync(CancellationToken ct)
    {
        var deleted = await releases.DeleteSnapshotsAsync(
            settings.KeptSnapshotCount,
            timeProvider.GetUtcNow() - settings.SnapshotRetention,
            ct);
        if (deleted > 0)
        {
            LogSnapshotsDeleted(deleted);
        }
    }

    [LoggerMessage(EventId = 8296, Level = LogLevel.Information,
        Message = "Content of {Releases} old product releases deleted; their history stays")]
    private partial void LogSnapshotsDeleted(int releases);
}
