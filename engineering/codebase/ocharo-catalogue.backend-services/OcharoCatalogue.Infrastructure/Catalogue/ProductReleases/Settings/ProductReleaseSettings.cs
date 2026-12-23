namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Settings;

/// <summary>Holds how long old product releases keep what they show (section <c>ProductReleases</c>).</summary>
public sealed record ProductReleaseSettings
{
    /// <summary>Holds the configuration section the settings bind from.</summary>
    public const string SectionName = "ProductReleases";

    /// <summary>Gets how many of the newest releases keep their content, whatever their age; at least 1.</summary>
    public int KeptSnapshotCount { get; init; } = 20;

    /// <summary>Gets how long every release keeps its content after its publication; zero or more.</summary>
    public TimeSpan SnapshotRetention { get; init; } = TimeSpan.FromDays(90);

    /// <summary>Gets the time between two deletions of old content; zero turns them off.</summary>
    public TimeSpan SnapshotSweepInterval { get; init; } = TimeSpan.FromDays(1);
}
