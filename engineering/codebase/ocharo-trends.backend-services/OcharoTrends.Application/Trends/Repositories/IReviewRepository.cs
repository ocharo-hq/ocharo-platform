using OcharoTrends.Domain.Trends.Models;

namespace OcharoTrends.Application.Trends.Repositories;

/// <summary>Persists per-organization video review decisions.</summary>
public interface IReviewRepository
{
    Task<IReadOnlyDictionary<string, Review>> ListAsync(Guid organization, CancellationToken cancellationToken);
    Task SaveAsync(Guid organization, string videoId, Review review, string subject, CancellationToken cancellationToken);
}
