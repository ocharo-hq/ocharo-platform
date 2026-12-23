namespace OcharoTrends.Domain.Trends.Models;

/// <summary>A review as stored; <paramref name="UpdatedAt"/> is its version.</summary>
public sealed record StoredReview(Review Review, Reviewer Reviewer, DateTimeOffset UpdatedAt);
