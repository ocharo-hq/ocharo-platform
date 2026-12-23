namespace OcharoCatalogue.Api.Configurations.Settings;

/// <summary>Holds the <c>Files</c> section: the WoD Files instance that keeps images and release artifacts.</summary>
public sealed record FilesSettings
{
    /// <summary>Holds the configuration section the settings bind from.</summary>
    public const string SectionName = "Files";

    /// <summary>Gets the root URL of WoD Files; unset, both stay in the local blob folder and the database.</summary>
    public string? BaseUrl { get; init; }

    /// <summary>Gets the instance's address; null when unset or not an http or https URL.</summary>
    public Uri? BaseAddress =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var address)
        && (address.Scheme == Uri.UriSchemeHttps || address.Scheme == Uri.UriSchemeHttp)
            ? address
            : null;
}
