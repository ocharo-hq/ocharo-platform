namespace OcharoTrends.Domain.Trends.Models;

public sealed record Review(string Status, string Note)
{
    public const string Unreviewed = "unreviewed";
    public const string Useful = "useful";
    public const string Skipped = "skipped";

    public bool IsValid() => Status is Unreviewed or Useful or Skipped
        && Note is { Length: <= 4000 } && !Note.Contains('\0');
}
