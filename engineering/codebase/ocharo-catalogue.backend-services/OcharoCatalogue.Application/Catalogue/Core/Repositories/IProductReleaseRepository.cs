using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using WoD.Sdk.Beta.Be.Foundation.Paging.Models;

namespace OcharoCatalogue.Application.Catalogue.Core.Repositories;

/// <summary>Defines the store of product releases: what the public feed serves and has served.</summary>
/// <remarks>The newest release is live unless it is withdrawn; an older one never comes back by itself.</remarks>
public interface IProductReleaseRepository
{
    /// <summary>Gets every release, newest first, without loading what they hold.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductReleaseSummary>> GetAllAsync(CancellationToken ct);

    /// <summary>Gets one page of the releases, newest first, without loading what they hold.</summary>
    /// <param name="page">The page.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductReleasePage> GetPageAsync(IndexedPaginationModel page, CancellationToken ct);

    /// <summary>Finds a release; null when unknown.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductReleaseSummary?> FindAsync(Guid id, CancellationToken ct);

    /// <summary>Finds the newest release, live or withdrawn; null before the first one.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductReleaseSummary?> FindLatestAsync(CancellationToken ct);

    /// <summary>Finds what a release shows; null when it is unknown or its content was deleted.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductReleaseSnapshot?> FindSnapshotAsync(Guid id, CancellationToken ct);

    /// <summary>Finds what a release keeps to tell later saves by; null when it is unknown or does not say.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductReleaseSources?> FindSourcesAsync(Guid id, CancellationToken ct);

    /// <summary>Stores a release as the live one, under the caller's name and the next number.</summary>
    /// <param name="draft">The release.</param>
    /// <param name="note">Why it is published.</param>
    /// <param name="liveReleaseId">The live release it was reviewed against; another one is a conflict.</param>
    /// <param name="sourceReleaseId">The older release it puts back; null for one of the saved products.</param>
    /// <param name="now">The current time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<ProductReleaseSummary> PublishAsync(
        ProductReleaseDraft draft,
        string note,
        Guid? liveReleaseId,
        Guid? sourceReleaseId,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Stores a release the host makes itself; false when another one was stored meanwhile.</summary>
    /// <param name="draft">The release.</param>
    /// <param name="note">Why the host makes it.</param>
    /// <param name="latestReleaseId">The newest release it follows; null for the first one.</param>
    /// <param name="now">The current time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<bool> TryAddBySystemAsync(
        ProductReleaseDraft draft,
        string note,
        Guid? latestReleaseId,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Withdraws the live release under the caller's name; any other release is a conflict.</summary>
    /// <param name="id">The release id.</param>
    /// <param name="reason">Why it is withdrawn.</param>
    /// <param name="now">The current time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<ProductReleaseSummary> WithdrawAsync(
        Guid id,
        string reason,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Deletes what old releases show, with their hold on its images; their rows stay.</summary>
    /// <param name="keptCount">How many of the newest releases keep their content, whatever their age.</param>
    /// <param name="publishedBefore">The time from which every release keeps its content.</param>
    /// <param name="ct">The token that cancels the write.</param>
    /// <returns>How many releases lost their content.</returns>
    Task<int> DeleteSnapshotsAsync(
        int keptCount,
        DateTimeOffset publishedBefore,
        CancellationToken ct);

    /// <summary>Gets the SHA-256 of every image a kept release shows.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<string>> GetImageHashesAsync(CancellationToken ct);

    /// <summary>Tells whether the live release shows the image <paramref name="sha256"/>.</summary>
    /// <param name="sha256">The image's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<bool> IsShownLiveAsync(string sha256, CancellationToken ct);
}
