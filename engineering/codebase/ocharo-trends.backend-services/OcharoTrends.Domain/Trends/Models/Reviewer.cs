namespace OcharoTrends.Domain.Trends.Models;

/// <summary>Who saved a review: the Identity subject, and a display name when the session had one.</summary>
public sealed record Reviewer(string Subject, string? Name);
