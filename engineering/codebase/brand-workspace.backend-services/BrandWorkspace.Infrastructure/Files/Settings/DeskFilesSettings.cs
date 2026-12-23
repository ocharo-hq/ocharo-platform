namespace BrandWorkspace.Infrastructure.Files.Settings;

/// <summary>Holds the <c>Files</c> section: the WoD Files instance Desk stores its media in.</summary>
public sealed record DeskFilesSettings
{
    /// <summary>Holds the section name.</summary>
    public const string SectionName = "Files";

    /// <summary>Gets the Files root URL; unset, every byte stays in PostgreSQL.</summary>
    public string? BaseUrl { get; init; }

    /// <summary>Gets how long the one file id backfill after a start may run.</summary>
    public TimeSpan BackfillTimeout { get; init; } = TimeSpan.FromMinutes(2);

    /// <summary>Gets whether this run stores media in WoD Files.</summary>
    public bool IsConfigured => !string.IsNullOrWhiteSpace(BaseUrl);
}
