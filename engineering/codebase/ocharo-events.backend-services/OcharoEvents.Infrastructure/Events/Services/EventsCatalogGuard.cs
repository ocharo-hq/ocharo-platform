using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Events.Settings;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoEvents.Infrastructure.Events.Services;

/// <summary>Refuses a route this service does not serve: Events unconfigured (503), or another catalog (404).</summary>
public static class EventsCatalogGuard
{
    /// <summary>Gets the refusal for a call on a catalog, before anything reaches WoD Events.</summary>
    /// <param name="settings">The configured Events instance and catalog.</param>
    /// <param name="catalog">The catalog the route names; null for a route outside any catalog.</param>
    /// <returns>The refusal, or null when the call is served.</returns>
    public static AppError? Refusal(EventsSettings settings, string? catalog = null)
    {
        ArgumentNullException.ThrowIfNull(settings);
        if (string.IsNullOrWhiteSpace(settings.BaseUrl))
            return OcharoEventsErrors.Unavailable("WoD Events is not configured for this service (Events:BaseUrl).");
        return catalog is null || string.Equals(catalog, settings.Catalog, StringComparison.Ordinal)
            ? null
            : OcharoEventsErrors.NotFound("The catalog was not found.");
    }
}
