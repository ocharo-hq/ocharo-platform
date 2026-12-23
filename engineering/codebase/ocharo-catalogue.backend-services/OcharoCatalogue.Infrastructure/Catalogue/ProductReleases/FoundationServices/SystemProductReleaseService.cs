using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the product releases the host makes itself: the first one, and one after a rollback.</summary>
/// <remarks>Run at every boot; each release is written once across hosts, whole or not at all.</remarks>
public sealed partial class SystemProductReleaseService(
    IProductReleaseRepository releases,
    LatestProductReleaseService latestReleases,
    ProductReleaseDraftService savedDrafts,
    EarlierBuildDraftService drafts,
    TimeProvider timeProvider,
    ILogger<SystemProductReleaseService> logger)
{
    private const string FirstNote = "First release: the products the public feed showed before releases.";

    private const string RollbackNote =
        "Release after a rollback: products, collections or settings were saved by a version that makes no releases.";

    /// <summary>Makes the release the public feed needs before the first request, when it needs one.</summary>
    /// <param name="ct">The token that cancels the write.</param>
    public async Task EnsureAsync(CancellationToken ct)
    {
        var latest = await latestReleases.FindAsync(ct);

        // A withdrawal is a person's decision, so no boot undoes it.
        if (latest is { Release.IsLive: false })
        {
            return;
        }

        var saved = await savedDrafts.BuildAsync(ct);
        var next = await drafts.FindAsync(latest, saved, ct);
        if (next is not null && ProductReleaseComparison.Compare(latest?.Snapshot, next.Snapshot).HasChanges)
        {
            await AddAsync(next, latest, ct);
        }
        else if (latest is null)
        {
            LogNothingToRelease();
        }

        var waiting = ProductReleaseComparison.Compare(next?.Snapshot ?? latest?.Snapshot, saved.Snapshot);
        if (waiting.HasChanges)
        {
            LogChangesWaiting(waiting.ChangeCount);
        }
    }

    private async Task AddAsync(
        ProductReleaseDraft draft,
        LatestProductRelease? latest,
        CancellationToken ct)
    {
        var isAdded = await releases.TryAddBySystemAsync(
            draft,
            latest is null ? FirstNote : RollbackNote,
            latest?.Release.Id,
            timeProvider.GetUtcNow(),
            ct);
        if (isAdded && latest is null)
        {
            LogFirstRelease(draft.Snapshot.Products.Count, draft.Snapshot.Collections.Count);
        }
        else if (isAdded)
        {
            LogReleaseAfterRollback(latest!.Release.Revision, draft.Snapshot.Products.Count);
        }
    }

    [LoggerMessage(EventId = 8291, Level = LogLevel.Information,
        Message = "First product release made of {Products} products and {Collections} collections")]
    private partial void LogFirstRelease(int products, int collections);

    [LoggerMessage(EventId = 8292, Level = LogLevel.Warning,
        Message = "There is no product release, so the public feed answers 503 until a person publishes")]
    private partial void LogNothingToRelease();

    [LoggerMessage(EventId = 8295, Level = LogLevel.Warning,
        Message = "A version without releases saved after release {Revision}; a new one of {Products} products follows it")]
    private partial void LogReleaseAfterRollback(int revision, int products);

    [LoggerMessage(EventId = 8297, Level = LogLevel.Warning,
        Message = "{Changes} saved changes are not public: they wait for a person to publish them")]
    private partial void LogChangesWaiting(int changes);
}
