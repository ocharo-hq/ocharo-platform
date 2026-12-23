namespace OcharoBrand.Infrastructure.Brand;

/// <summary>Represents where Brand stores its media (section <c>Files</c>).</summary>
public sealed record BrandFilesSettings
{
    /// <summary>The configuration section the host binds.</summary>
    public const string SectionName = "Files";

    /// <summary>Gets the root URL of the WoD Files instance; unset, media stay in the local blob folder.</summary>
    public string? BaseUrl { get; init; }

    /// <summary>Gets the instance's address; none when media stay local or the setting is not a web address.</summary>
    public Uri? BaseAddress =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var address) && (address.Scheme == Uri.UriSchemeHttps || address.Scheme == Uri.UriSchemeHttp)
            ? address : null;
}
