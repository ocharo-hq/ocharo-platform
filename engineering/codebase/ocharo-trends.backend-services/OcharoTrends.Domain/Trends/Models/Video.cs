namespace OcharoTrends.Domain.Trends.Models;

public sealed record Video(
    string Id,
    string Title,
    string Url,
    string Creator,
    string Format,
    string? PublishedAt = null,
    string Status = Review.Unreviewed,
    string Note = "",
    string[]? Tags = null,
    DateTimeOffset? UpdatedAt = null,
    Reviewer? Reviewer = null)
{
    public Video Apply(StoredReview stored) => this with
    {
        Status = stored.Review.Status,
        Note = stored.Review.Note,
        UpdatedAt = stored.UpdatedAt,
        Reviewer = stored.Reviewer,
    };
}
