using OcharoTrends.Api.Access;
using OcharoTrends.Infrastructure.Trends.Services;
using WoD.Sdk.Beta.Be.Data;
using WoD.Sdk.Beta.Be.Foundation.Validation;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Validation;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoTrends.Api.Configurations;

/// <summary>Extends the host builder and the web application for startup wiring.</summary>
public static partial class HostConfiguration
{
    /// <summary>Configures the application builder (services).</summary>
    public static WebApplicationBuilder Configure(this WebApplicationBuilder builder)
    {
        builder.AddApiDefaults(options =>
        {
            options.ServiceName = "ocharo-trends";
            options.EnableOtlpExporters = false;
            options.EnableRateLimiting = false;
            options.EnableOutputCache = false;
            options.EnableCrossOriginEmbedderPolicy = false;
            options.EnableHttpsRedirection = false;
            options.TrustProxiesFrom(builder.Configuration.GetSection("Deployment"));
            options.SpaHosting = _ => { };
        });

        var handlers = typeof(TrendLibrary).Assembly;
        builder.Services
            .AddMediator(handlers)
            .AddFluentValidatorsFromAssemblies(handlers)
            .AddMediatorValidatingInterceptor();

        return builder.AddTrendLibrary().AddReviewAccess();
    }

    /// <summary>Runs startup tasks, then configures middleware and endpoints.</summary>
    public static async Task<WebApplication> ConfigureAsync(this WebApplication app)
    {
        // Intake and guide files load before the host listens, so a broken file stops the boot.
        app.Services.GetRequiredService<TrendLibrary>();
        if (app.Services.GetRequiredService<ReviewAccess>().Enabled)
            await app.Services.MigrateBespokeOnStartupAsync(app.Lifetime.ApplicationStopping);
        return app.ConfigureHttpSurface();
    }
}
