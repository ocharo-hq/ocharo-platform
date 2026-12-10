namespace OcharoTrends.Domain.Trends.Models;

/// <summary>One storyboard frame: an image path relative to the storyboard folder, as `{guide-slug}/{file}`, and its caption.</summary>
public sealed record GuideFrame(string Image, string Caption);
