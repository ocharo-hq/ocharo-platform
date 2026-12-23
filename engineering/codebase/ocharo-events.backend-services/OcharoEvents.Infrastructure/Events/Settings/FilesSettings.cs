namespace OcharoEvents.Infrastructure.Events.Settings;

/// <summary>Holds the <c>Files</c> section: the WoD Files tenant that keeps SCFD's copies of event images.</summary>
/// <remarks>Set <see cref="BaseUrl"/> and <see cref="ApiKey"/> together, or neither.</remarks>
public sealed record FilesSettings
{
    /// <summary>Holds the section's name.</summary>
    public const string SectionName = "Files";

    /// <summary>Holds the longest <see cref="LinkTimeout"/> a host may set.</summary>
    public static readonly TimeSpan MaxLinkTimeout = TimeSpan.FromSeconds(30);

    /// <summary>Gets the root URL of the WoD Files instance.</summary>
    public string? BaseUrl { get; init; }

    /// <summary>Gets the secret tenant API key, holding <c>files.read</c> only.</summary>
    public string? ApiKey { get; init; }

    /// <summary>Gets how long the image route waits for a signed link before it answers the source link.</summary>
    public TimeSpan LinkTimeout { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>Says whether the stored copies are asked for: an absolute URL and a key, both set.</summary>
    /// <returns>Whether the Files client can be built.</returns>
    public bool IsConfigured() => !string.IsNullOrWhiteSpace(ApiKey) && Uri.TryCreate(BaseUrl, UriKind.Absolute, out _);

    /// <inheritdoc />
    public override string ToString() => SectionName;
}
