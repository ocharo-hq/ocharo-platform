using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Npgsql;
using OcharoBrand.Api.Brand;
using OcharoBrand.Infrastructure.RuntimeConfig.Settings;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Application.Brand.Services;
using OcharoBrand.Infrastructure;
using OcharoBrand.Infrastructure.Brand;
using OcharoBrand.Infrastructure.Brand.Caching;
using OcharoBrand.Infrastructure.Brand.FoundationServices;
using OcharoBrand.Persistence;
using OcharoBrand.Persistence.Brand.Mappers;
using OcharoBrand.Persistence.Brand.Repositories;
using OcharoBrand.Persistence.Import;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Foundation.Configuration;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Options;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Validation;
using WoD.Sdk.Beta.Be.Foundation.Validation;
using WoD.Sdk.Beta.Be.Observability.HealthChecks;
using WoD.Sdk.Beta.Be.Storage.Core;
using WoD.Sdk.Beta.Be.Storage.FileSystem;
using WoD.Sdk.Beta.Be.Web.Json;
using WoD.Sdk.Beta.Be.Web.ProblemDetails;
using WoD.Sdk.Beta.Be.Web.RateLimit;
using WoD.Sdk.Beta.Be.Identity.Bff;
using WoD.Sdk.Beta.Be.Files.Client;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoBrand.Api.Configurations;

public static partial class HostConfiguration
{
    /// <summary>Registers Brand's PostgreSQL store, its migration set, readiness check and SQLite import.</summary>
    /// <remarks>No key reaches an Identity table: a person's <c>sub</c> and name are plain values.</remarks>
    private static WebApplicationBuilder AddPostgresDatabase(this WebApplicationBuilder builder)
    {
        // The configured string, not the data source's: a data source drops the password from its own copy.
        static string ConnectionString(IServiceProvider provider) =>
            provider.GetRequiredService<IConfiguration>().GetConnectionString(BrandDatabaseConstants.ConnectionStringName)
            ?? throw new InvalidOperationException($"ConnectionStrings:{BrandDatabaseConstants.ConnectionStringName} is required.");
        builder.Services.AddSingleton(provider => NpgsqlDataSource.Create(ConnectionString(provider)));
        builder.Services.AddKeyedSingleton<IDbConnectionFactory>(BrandDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DataSourceConnectionFactory(provider.GetRequiredService<NpgsqlDataSource>()));
        builder.Services.AddKeyedSingleton(BrandDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DatabaseSettings { ConnectionString = ConnectionString(provider) });
        builder.Services.AddDatabaseBespokeMigrationSet(
            BrandDatabaseConstants.MigrationSetName,
            static _ => new EmbeddedResourceMigrationBroker(typeof(OcharoBrandDbContext).Assembly, BrandDatabaseConstants.MigrationResourcePrefix),
            static migration =>
            {
                migration.SchemaName = BrandDatabaseConstants.Schema;
                migration.SchemaOwner = "product";
                migration.AdvisoryLockId = BrandDatabaseConstants.AdvisoryLockId;
                migration.Version = BuildIdentity.MigrationVersion;
                migration.Release = BuildIdentity.MigrationRelease;
            });
        builder.Services.AddDbContext<OcharoBrandDbContext>((provider, options) =>
            options.UseNpgsql(provider.GetRequiredService<NpgsqlDataSource>()).UseSnakeCaseNamingConvention());
        builder.Services.AddHealthChecks().AddDatabaseReadinessCheck<OcharoBrandDbContext>();
        builder.AddLegacySqlite();
        return builder;
    }

    /// <summary>Registers where the retired SQLite store, its key ring and its blob folder sit, from today's settings, and
    /// the one-time import that copies them; relative paths resolve against the content root.</summary>
    /// <remarks>The key ring defaults to today's <c>DataProtection:KeysPath</c>, else a local run's machine folder.</remarks>
    private static WebApplicationBuilder AddLegacySqlite(this WebApplicationBuilder builder)
    {
        builder.Services.AddSingleton(provider =>
        {
            var configuration = provider.GetRequiredService<IConfiguration>();
            var environment = provider.GetRequiredService<IHostEnvironment>();
            var configured = configuration.GetSection(LegacySqliteSettings.SectionName).Get<LegacySqliteSettings>() ?? new LegacySqliteSettings();
            var keys = configuration[$"{LegacySqliteSettings.SectionName}:{nameof(LegacySqliteSettings.KeysPath)}"]
                ?? configuration["DataProtection:KeysPath"]
                ?? (environment.IsLocalRun(configuration) ? LocalKeyRing(environment) : configured.KeysPath);
            var blobs = configuration[$"{LegacySqliteSettings.SectionName}:{nameof(LegacySqliteSettings.BlobsPath)}"]
                ?? Path.Combine(provider.GetRequiredService<IOptions<BrandOptions>>().Value.DataRoot, "blobs");
            var root = environment.ContentRootPath;
            return configured with
            {
                Path = Path.GetFullPath(configured.Path, root),
                KeysPath = Path.GetFullPath(keys, root),
                BlobsPath = Path.GetFullPath(blobs, root),
            };
        });
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<LegacySqliteImport>();
        return builder;
    }

    /// <summary>The machine folder a local run kept its key ring in before the move.</summary>
    private static string LocalKeyRing(IHostEnvironment environment) =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ocharo-brand", environment.EnvironmentName, "keys");

    /// <summary>Registers brand identity, media, the draft/release handlers behind the mediator and their persistence adapters;
    /// a save that loses to a concurrent one answers a conflict.</summary>
    private static WebApplicationBuilder AddBrand(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<IDraftRepository, PostgresDraftRepository>();
        builder.Services.AddScoped<ILogoVersionRepository, PostgresLogoVersionRepository>();
        builder.Services.AddScoped<IReleaseRepository, PostgresReleaseRepository>();
        builder.Services.AddScoped<IAppearanceRepository, PostgresAppearanceRepository>();
        builder.Services.AddScoped<IMediaBlobRepository, PostgresMediaBlobRepository>();
        builder.Services.AddScoped<IConsumerRepository, PostgresConsumerRepository>();
        builder.Services.AddExceptionMappingRule<PostgresBusyExceptionMappingRule>();
        builder.Services.AddOptions<BrandOptions>().Bind(builder.Configuration.GetSection(BrandOptions.Section))
            .ValidateDataAnnotations()
            .ValidateOnStart();
        // Resolve final options after host/test overrides; retain the host content-root anchor.
        var contentRoot = builder.Environment.ContentRootPath;
        builder.Services.AddSingleton<IBlobRepository>(provider =>
        {
            var dataRoot = provider.GetRequiredService<IOptions<BrandOptions>>().Value.DataRoot;
            var root = Path.IsPathRooted(dataRoot) ? dataRoot : Path.Combine(contentRoot, dataRoot);
            return new LocalFileBlobRepository(Path.Combine(root, "blobs"));
        });
        builder.AddBrandFiles();
        builder.Services.AddScoped<BrandDraftService>();
        builder.Services.AddSingleton<PublicKitCache>();
        builder.Services.AddSingleton<PublicMediaLinkCache>();
        builder.Services.AddSingleton<ConsumerTouchTracker>();
        builder.Services.AddScoped<PublicBrandService>();
        builder.Services.AddScoped<PublicMediaService>();
        builder.Services.AddScoped<BrandSeeder>();
        // The SDK registration converts a handler's thrown failure into its AppResult, outermost.
        var handlers = typeof(InfrastructureAssembly).Assembly;
        builder.Services
            .AddMediator(handlers)
            .AddFluentValidatorsFromAssemblies(handlers)
            .AddMediatorValidatingInterceptor();

        return builder;
    }

    /// <summary>Registers the media store: WoD Files when <c>Files:BaseUrl</c> is set, else local blobs.</summary>
    /// <remarks>Read at resolve time, so a test host's settings decide; a non-web address stops the boot.</remarks>
    private static WebApplicationBuilder AddBrandFiles(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedSettings<BrandFilesSettings>(builder.Configuration, BrandFilesSettings.SectionName, rules => rules
            .ValidateSetting(nameof(BrandFilesSettings.BaseUrl), "url",
                settings => string.IsNullOrEmpty(settings.BaseUrl) || settings.BaseAddress is not null,
                "Files:BaseUrl must be an absolute http or https address."));
        builder.Services.AddFilesClient(_ => { });
        builder.Services.AddOptions<FilesClientOptions>().Configure<IConfiguration, BrandFilesSettings>((files, configuration, settings) =>
        {
            if (settings.BaseAddress is not { } address)
                return;
            files.BaseAddress = address;
            if (!Uri.TryCreate(configuration["Identity:Client:Authority"], UriKind.Absolute, out var authority))
                return;
            files.Identity = new FilesClientIdentityOptions
            {
                TokenEndpoint = new Uri(authority, "connect/token"),
                ClientId = configuration["Identity:Client:ClientId"] ?? string.Empty,
                ClientSecret = configuration["Identity:Client:ClientSecret"] ?? string.Empty,
            };
        });
        builder.Services.AddScoped<MediaStore>();
        builder.Services.AddScoped<FilesMediaStore>();
        builder.Services.AddScoped<FilesMediaBackfill>();
        builder.Services.AddScoped<IMediaStore>(provider => UsesFiles(provider)
            ? provider.GetRequiredService<FilesMediaStore>()
            : provider.GetRequiredService<MediaStore>());
        return builder;
    }

    /// <summary>Tells whether this run stores media in WoD Files.</summary>
    private static bool UsesFiles(IServiceProvider provider) =>
        provider.GetRequiredService<BrandFilesSettings>().BaseAddress is not null;

    /// <summary>Registers the public runtime settings the SPA reads at startup: the Ocharo app and site addresses.</summary>
    private static WebApplicationBuilder AddRuntimeConfig(this WebApplicationBuilder builder)
    {
        // Every address is optional, and a malformed one is left out rather than failing the host over a menu link.
        builder.Services.AddValidatedSettings<OcharoAppsSettings>(builder.Configuration, OcharoAppsSettings.SectionName, _ => { });
        return builder;
    }

    /// <summary>Warns once about each configured app address the runtime config leaves out.</summary>
    private static void WarnAboutRejectedRuntimeConfig(this WebApplication app)
    {
        var rejected = app.Services.GetRequiredService<OcharoAppsSettings>().RejectedSettings();
        if (rejected.Count > 0)
            LogRuntimeConfigRejected(app.Logger, string.Join(", ", rejected));
    }

    /// <summary>The rate-limit policy of the anonymous public kit.</summary>
    public const string PublicKitRateLimit = "public-kit";

    /// <summary>Requests an address may make to the public kit a minute, unless configuration says otherwise.</summary>
    private const int PublicKitRequestsPerMinute = 600;

    /// <summary>Registers the public kit's rate limit, wide enough for an app that reads it for its visitors.</summary>
    private static WebApplicationBuilder AddPublicKitRateLimit(this WebApplicationBuilder builder)
    {
        builder.Services.PostConfigure<RateLimitSettings>(settings =>
            settings.Policies.TryAdd(PublicKitRateLimit, new RateLimitPolicySettings { PermitLimit = PublicKitRequestsPerMinute }));
        return builder;
    }

    /// <summary>Registers controller delivery, SDK problem details and the public kit's rate limit.</summary>
    private static WebApplicationBuilder AddHttpSurface(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpProblemDetails();
        builder.Services.AddControllersWithSdkJson();
        return builder.AddPublicKitRateLimit();
    }

    /// <summary>Configures the SDK pipeline — secure headers, compression, the operator SPA, <c>/health</c> and the SPA
    /// fallback, whose unknown <c>/api</c> routes answer a JSON 404 — with SDK problem details, Brand's headers and access
    /// between routing and the endpoints, then the brand API and the Identity session routes. Static files, the SPA fallback and
    /// the public routes (<see cref="Access.BrandAccess.IsPublic"/>) answer anonymously; an unknown private route needs a
    /// session too, so it discloses nothing to an anonymous caller.</summary>
    private static WebApplication ConfigureHttpSurface(this WebApplication app)
    {
        app.UseApiDefaults(pipeline =>
        {
            pipeline.UseHttpProblemDetails();
            pipeline.UseMiddleware<BrandResponseHeadersMiddleware>();
            pipeline.UseMiddleware<BrandVisitorNetworkMiddleware>();
            pipeline.UseAccess();
            pipeline.UseMiddleware<BrandStorageMovingMiddleware>();
        });
        app.WarnAboutRejectedRuntimeConfig();
        app.MapControllers();
        app.MapIdentityBffEndpoints();
        return app;
    }

    /// <summary>Seeds an empty brand and fills file ids before traffic starts; while the retired SQLite store waits for
    /// <c>import-sqlite</c>, neither runs, so the copy finds PostgreSQL as the migration left it.</summary>
    private static async Task<WebApplication> InitializeBrandAsync(this WebApplication app)
    {
        if (app.Services.GetRequiredService<LegacySqliteSettings>().Waiting)
        {
            LogStorageWaits(app.Logger);
            return app;
        }

        using var scope = app.Services.CreateScope();
        if (UsesFiles(scope.ServiceProvider))
            await scope.ServiceProvider.BackfillFileIdsAsync(app.Logger);
        await scope.ServiceProvider.GetRequiredService<BrandSeeder>().SeedIfEmptyAsync(CancellationToken.None);
        return app;
    }

    /// <summary>Fills the file ids the migration made; an unreachable Files leaves those files on local bytes, never the boot.</summary>
    private static async Task BackfillFileIdsAsync(this IServiceProvider services, ILogger logger)
    {
        try
        {
            await services.GetRequiredService<FilesMediaBackfill>().RunAsync(CancellationToken.None);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or InvalidOperationException)
        {
            LogFilesUnreachable(logger, exception);
        }
    }

    [LoggerMessage(EventId = 8278, Level = LogLevel.Warning, Message = "Runtime config leaves out {Settings}: each must be a plain HTTPS address.")]
    private static partial void LogRuntimeConfigRejected(ILogger logger, string settings);

    [LoggerMessage(EventId = 8279, Level = LogLevel.Warning, Message = "Brand's SQLite store waits for `import-sqlite`; brand routes answer 503 until it is copied.")]
    private static partial void LogStorageWaits(ILogger logger);

    [LoggerMessage(EventId = 8280, Level = LogLevel.Warning, Message = "Brand's file ids stay unfilled: WoD Files could not be reached at boot.")]
    private static partial void LogFilesUnreachable(ILogger logger, Exception exception);
}
