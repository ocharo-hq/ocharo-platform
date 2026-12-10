namespace OcharoTrends.Domain.Trends.Models;

public sealed record Guide(
    string Slug,
    string Title,
    string Kind,
    string Summary,
    string[] Steps,
    GuideExample[] Examples,
    GuideFrame[]? Storyboard = null);
