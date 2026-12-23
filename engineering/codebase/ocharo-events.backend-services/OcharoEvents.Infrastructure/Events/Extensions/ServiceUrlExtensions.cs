namespace OcharoEvents.Infrastructure.Events.Extensions;

/// <summary>Extends a configured text with the check of another service's root URL.</summary>
public static class ServiceUrlExtensions
{
    /// <summary>Says whether the text is an absolute https URL, or an http one where that is allowed.</summary>
    /// <param name="value">The configured text.</param>
    /// <param name="isHttpAllowed">Whether plain http passes too.</param>
    /// <returns>Whether a client may call the URL.</returns>
    public static bool IsServiceUrl(this string? value, bool isHttpAllowed) =>
        Uri.TryCreate(value, UriKind.Absolute, out var url)
        && (url.Scheme == Uri.UriSchemeHttps || (isHttpAllowed && url.Scheme == Uri.UriSchemeHttp));
}
