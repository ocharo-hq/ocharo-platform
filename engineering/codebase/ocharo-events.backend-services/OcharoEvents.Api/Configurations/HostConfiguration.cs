using OcharoEvents.Infrastructure.Events.Services;
using WoD.Sdk.Beta.Be.Data;
using WoD.Sdk.Beta.Be.Foundation.Validation;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Validation;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoEvents.Api.Configurations;

/// <summary>Extends the host builder and the web application for startup wiring.</summary>
public static partial class HostConfiguration
{
    /// <summary>Configures the application builder (services).</summary>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    public static WebApplicationBuilder Configure(this WebApplicationBuilder builder)
    {
        // The SDK boot floor comes first: it reads the target's mounted settings and, on a local run, this machine's.
        builder.AddApiDefaults(options =>
        {
            options.ServiceName = "ocharo-events";
            options.EnableOtlpExporters = false;
            options.EnableRateLimiting = false;
            options.EnableOutputCache = false;
            options.EnableCrossOriginEmbedderPolicy = false;
            // The ingress terminates TLS.
            options.EnableHttpsRedirection = false;
            options.SpaHosting = _ => { };
            // Behind the TLS-terminating ingress, sign-in and the write checks need the forwarded scheme.
            options.TrustProxiesFrom(builder.Configuration.GetSection("Deployment"));
        });

        var handlers = typeof(EventsApiService).Assembly;
        builder.Services
            .AddMediator(handlers)
            .AddFluentValidatorsFromAssemblies(handlers)
            .AddMediatorValidatingInterceptor();

        return builder.AddPostgresDatabase().AddAccess().AddEvents().AddEventImages().AddEventsFilters().AddRuntimeConfig().AddHttpSurface();
    }

    /// <summary>Runs startup tasks, then configures middleware and endpoints.</summary>
    /// <param name="app">The built host.</param>
    /// <returns>The configured host.</returns>
    public static async Task<WebApplication> ConfigureAsync(this WebApplication app)
    {
        // A local run applies every set at boot; a deployed boot only verifies the levels the migrate step applied.
        await app.Services.MigrateBespokeOnStartupAsync(app.Lifetime.ApplicationStopping);
        return app.ConfigureHttpSurface();
    }
}
