using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using OcharoEvents.Infrastructure.RuntimeConfig.Settings;
using OcharoEvents.Application.Preferences.Repositories;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Events.Extensions;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Events.Settings;
using OcharoEvents.Infrastructure.Preferences.Parsers;
using OcharoEvents.Infrastructure.Preferences.Services;
using OcharoEvents.Persistence;
using OcharoEvents.Persistence.Preferences.Repositories;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Events.Client;
using WoD.Sdk.Beta.Be.Files.Client;
using WoD.Sdk.Beta.Be.Foundation.Configuration;
using WoD.Sdk.Beta.Be.Foundation.Configuration.ConfigCheck;
using WoD.Sdk.Beta.Be.Foundation.Options;
using WoD.Sdk.Beta.Be.Identity.Bff;
using WoD.Sdk.Beta.Be.Observability.HealthChecks;
using WoD.Sdk.Beta.Be.Web.Json;
using WoD.Sdk.Beta.Be.Web.ProblemDetails;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoEvents.Api.Configurations;

public static partial class HostConfiguration
{
    /// <summary>Registers the product database: the <c>ocharo_events</c> set, its context and health check.</summary>
    /// <remarks>The set keys into no Identity table: the service stores no event and no organization row.</remarks>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddPostgresDatabase(this WebApplicationBuilder builder)
    {
        // The configured string, not the data source's: a data source drops the password from its own copy.
        static string ConnectionString(IServiceProvider provider) =>
            provider.GetRequiredService<IConfiguration>().GetConnectionString(EventsDatabaseConstants.ConnectionStringName)
            ?? throw new InvalidOperationException($"ConnectionStrings:{EventsDatabaseConstants.ConnectionStringName} is required.");
        builder.Services.AddSingleton(provider => NpgsqlDataSource.Create(ConnectionString(provider)));
        builder.Services.AddKeyedSingleton<IDbConnectionFactory>(EventsDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DataSourceConnectionFactory(provider.GetRequiredService<NpgsqlDataSource>()));
        builder.Services.AddKeyedSingleton(EventsDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DatabaseSettings { ConnectionString = ConnectionString(provider) });
        builder.Services.AddDatabaseBespokeMigrationSet(
            EventsDatabaseConstants.MigrationSetName,
            static _ => new EmbeddedResourceMigrationBroker(typeof(OcharoEventsDbContext).Assembly, EventsDatabaseConstants.MigrationResourcePrefix),
            static migration =>
            {
                migration.SchemaName = EventsDatabaseConstants.Schema;
                migration.SchemaOwner = "product";
                migration.AdvisoryLockId = EventsDatabaseConstants.AdvisoryLockId;
                migration.Version = BuildIdentity.MigrationVersion;
                migration.Release = BuildIdentity.MigrationRelease;
            });
        builder.Services.AddDbContext<OcharoEventsDbContext>((provider, options) =>
            options.UseNpgsql(provider.GetRequiredService<NpgsqlDataSource>()).UseSnakeCaseNamingConvention());
        builder.Services.AddHealthChecks().AddDatabaseReadinessCheck<OcharoEventsDbContext>();
        return builder;
    }

    /// <summary>Registers the Events page's mirror and the delivery digests over WoD Events' client.</summary>
    /// <remarks>Calls exchange the signed-in person's token by this host's own <c>Identity:Client</c>.</remarks>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddEvents(this WebApplicationBuilder builder)
    {
        // The rules run at validation, after every configuration source is in, a test host's included.
        builder.Services.AddValidatedSettings<EventsSettings>(
            builder.Configuration, EventsSettings.SectionName, rules => rules
            .ValidateSetting(nameof(EventsSettings.BaseUrl), "required",
                events => !string.IsNullOrWhiteSpace(events.BaseUrl) || builder.IsLocalRun(),
                "Events:BaseUrl is required: WoD Events serves the Events page, "
                    + "and this service keeps no events store.")
            .ValidateSetting(nameof(EventsSettings.BaseUrl), "absolute-url",
                events => string.IsNullOrWhiteSpace(events.BaseUrl)
                    || events.BaseUrl.IsServiceUrl(builder.IsLocalRun()),
                "Events:BaseUrl must be an absolute https URL; only a local run may use http.")
            .ValidateSetting(nameof(EventsSettings.Catalog), "required",
                events => !string.IsNullOrWhiteSpace(events.Catalog),
                "Events:Catalog is required: it names the one catalog the Events page serves."));
        builder.Services.AddSettingsRoot(EventsSettings.SectionName);
        builder.Services.AddEventsClient(_ => { });
        builder.Services.AddOptions<EventsClientOptions>()
            .Configure<EventsSettings, IConfiguration>((events, settings, configuration) =>
            {
                if (!Uri.TryCreate(settings.BaseUrl, UriKind.Absolute, out var address)) return;
                events.BaseAddress = address;
                if (Uri.TryCreate(configuration["Identity:Client:Authority"], UriKind.Absolute, out var authority))
                    events.Identity = new EventsClientIdentityOptions
                    {
                        TokenEndpoint = new Uri(authority, "connect/token"),
                        ClientId = configuration["Identity:Client:ClientId"] ?? string.Empty,
                        ClientSecret = configuration["Identity:Client:ClientSecret"] ?? string.Empty,
                    };
            });
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddScoped<EventsCallService>();
        builder.Services.AddScoped<EventsApiService>();
        builder.Services.AddScoped<EventDigestsService>();
        return builder;
    }

    /// <summary>Registers the event image route's reach to SCFD's copies in WoD Files, by a read-only key.</summary>
    /// <remarks>The settings are optional as a pair; without them the client is never resolved.</remarks>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddEventImages(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedSettings<FilesSettings>(
            builder.Configuration, FilesSettings.SectionName, rules => rules
            .ValidateSetting(nameof(FilesSettings.BaseUrl), "required",
                files => string.IsNullOrWhiteSpace(files.ApiKey) || !string.IsNullOrWhiteSpace(files.BaseUrl),
                "Files:BaseUrl is required with Files:ApiKey; set both or neither.")
            .ValidateSetting(nameof(FilesSettings.ApiKey), "required",
                files => string.IsNullOrWhiteSpace(files.BaseUrl) || !string.IsNullOrWhiteSpace(files.ApiKey),
                "Files:ApiKey is required with Files:BaseUrl; set both or neither.")
            .ValidateSetting(nameof(FilesSettings.BaseUrl), "absolute-url",
                files => string.IsNullOrWhiteSpace(files.BaseUrl) || files.BaseUrl.IsServiceUrl(builder.IsLocalRun()),
                "Files:BaseUrl must be an absolute https URL; only a local run may use http.")
            .ValidateSetting(nameof(FilesSettings.LinkTimeout), "range",
                files => files.LinkTimeout > TimeSpan.Zero && files.LinkTimeout <= FilesSettings.MaxLinkTimeout,
                "Files:LinkTimeout must be above zero and at most 30 seconds."));
        builder.Services.AddSettingsRoot(FilesSettings.SectionName);
        builder.Services.AddFilesClient(_ => { });
        builder.Services.AddOptions<FilesClientOptions>().Configure<FilesSettings>((client, settings) =>
        {
            if (!settings.IsConfigured()) return;
            client.BaseAddress = new Uri(settings.BaseUrl!);
            client.ApiKey = settings.ApiKey!;
        });
        builder.Services.AddMemoryCache();
        builder.Services.AddScoped<EventImagesService>();
        return builder;
    }

    /// <summary>Registers the saved Events filters: the repository, the body parser and the service.</summary>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddEventsFilters(this WebApplicationBuilder builder)
    {
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<IUserEventsFiltersRepository, PostgresUserEventsFiltersRepository>();
        builder.Services.AddSingleton<EventsFiltersParser>();
        builder.Services.AddScoped<UserEventsFiltersService>();
        return builder;
    }

    /// <summary>Registers the public runtime settings the SPA reads: the Ocharo app and site addresses.</summary>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddRuntimeConfig(this WebApplicationBuilder builder)
    {
        // Every address is optional, and a malformed one is left out rather than failing the host over a menu link.
        builder.Services.AddValidatedSettings<OcharoAppsSettings>(builder.Configuration, OcharoAppsSettings.SectionName, _ => { });
        builder.Services.AddSettingsRoot(OcharoAppsSettings.SectionName);
        return builder;
    }

    /// <summary>Warns once about each configured app address the runtime config leaves out.</summary>
    /// <param name="app">The built host.</param>
    private static void WarnAboutRejectedRuntimeConfig(this WebApplication app)
    {
        var rejected = app.Services.GetRequiredService<OcharoAppsSettings>().RejectedSettings();
        if (rejected.Count > 0)
            app.Logger.AddressesRejected(string.Join(", ", rejected));
    }

    /// <summary>Registers controllers on the SDK wire contract and problem details, whatever is accepted.</summary>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddHttpSurface(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpProblemDetails();
        builder.Services.AddControllersWithSdkJson();
        return builder;
    }

    /// <summary>Configures the SDK pipeline with the SPA, health, the session pipeline and the API routes.</summary>
    /// <param name="app">The built host.</param>
    /// <returns>The same host.</returns>
    private static WebApplication ConfigureHttpSurface(this WebApplication app)
    {
        app.UseApiDefaults(pipeline =>
        {
            pipeline.UseHttpProblemDetails();
            pipeline.UseAccess();
        });
        app.WarnAboutRejectedRuntimeConfig();
        app.MapControllers();
        app.MapIdentityBffEndpoints();
        return app;
    }
}
