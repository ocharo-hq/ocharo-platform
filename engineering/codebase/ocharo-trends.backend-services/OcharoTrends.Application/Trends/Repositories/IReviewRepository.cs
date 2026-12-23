using OcharoTrends.Domain.Trends.Models;

namespace OcharoTrends.Application.Trends.Repositories;

/// <summary>Persists per-organization video review decisions.</summary>
public interface IReviewRepository
{
    /// <summary>Lists an organization's stored reviews by video ID.</summary>
    Task<IReadOnlyDictionary<string, StoredReview>> ListAsync(Guid organization, CancellationToken cancellationToken);

    /// <summary>Finds one stored review, or null when the video was never reviewed.</summary>
    Task<StoredReview?> FindAsync(Guid organization, string videoId, CancellationToken cancellationToken);

    /// <summary>Writes a review over the expected version; null, writing nothing, when it differs.</summary>
    Task<StoredReview?> SaveAsync(Guid organization, string videoId, Review review, Reviewer reviewer,
        DateTimeOffset? expectedUpdatedAt, CancellationToken cancellationToken);
}
