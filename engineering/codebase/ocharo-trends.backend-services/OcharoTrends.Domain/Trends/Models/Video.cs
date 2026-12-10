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
    string[]? Tags = null)
{
    public Video Apply(Review review) => this with { Status = review.Status, Note = review.Note };
}
