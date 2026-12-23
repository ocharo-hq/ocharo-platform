using System.Net;

namespace BrandWorkspace.Api.Configurations.Settings;

/// <summary>Holds the <c>ImageProcessing</c> section: the private background-removal worker Desk calls.</summary>
public sealed record ImageProcessingSettings
{
    /// <summary>Holds the section name.</summary>
    public const string SectionName = "ImageProcessing";

    /// <summary>Gets the worker's origin; unset, background removal reads unavailable.</summary>
    public string? WorkerBaseUrl { get; init; }

    /// <summary>Gets the key the worker admits, 16 to 512 characters; required with an origin.</summary>
    public string? WorkerKey { get; init; }

    /// <summary>Tells whether the SDK's worker client calls <paramref name="value"/>.</summary>
    /// <param name="value">An HTTPS origin, or an HTTP one on loopback or a single-label container name.</param>
    public static bool IsWorkerOrigin(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && uri.UserInfo.Length == 0 && uri.Query.Length == 0 && uri.Fragment.Length == 0 && uri.AbsolutePath == "/"
        && (uri.Scheme == Uri.UriSchemeHttps
            || uri.Scheme == Uri.UriSchemeHttp && (IPAddress.TryParse(uri.Host, out var address)
                ? IPAddress.IsLoopback(address)
                : uri.HostNameType == UriHostNameType.Dns && !uri.Host.Contains('.')));

    /// <summary>Tells whether <paramref name="key"/> is one the SDK's worker client sends.</summary>
    /// <param name="key">The configured key.</param>
    public static bool IsWorkerKey(string? key) => key is { Length: >= 16 and <= 512 } && !key.Any(char.IsControl);
}
