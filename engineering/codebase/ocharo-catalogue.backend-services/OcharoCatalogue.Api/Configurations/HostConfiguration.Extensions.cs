using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Catalogue.Core.Middlewares;
using OcharoCatalogue.Api.Catalogue.Core.Services;
using OcharoCatalogue.Api.Catalogue.Core.Trackers;
using OcharoCatalogue.Api.Configurations.Settings;
using OcharoCatalogue.Infrastructure.RuntimeConfig.Settings;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Services;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Infrastructure;
using OcharoCatalogue.Infrastructure.Catalogue.Collections.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Importing.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Repositories;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Caches;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Settings;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Validators;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using OcharoCatalogue.Persistence;
using OcharoCatalogue.Persistence.Catalogue;
using OcharoCatalogue.Persistence.Import;
using Npgsql;
using WoD.Sdk.Beta.Be.Data;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;
using WoD.Sdk.Beta.Be.Data.Errors;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Files.Client;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Options;
using WoD.Sdk.Beta.Be.Jobs.Core;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Validation;
using WoD.Sdk.Beta.Be.Foundation.Validation;
using WoD.Sdk.Beta.Be.Observability.HealthChecks;
using WoD.Sdk.Beta.Be.Storage.Core;
using WoD.Sdk.Beta.Be.Storage.FileSystem;
using WoD.Sdk.Beta.Be.Web.Json;
using WoD.Sdk.Beta.Be.Web.ProblemDetails;
using WoD.Sdk.Beta.Be.Web.RateLimit;

namespace OcharoCatalogue.Api.Configurations;

public static partial class HostConfiguration
{
    /// <summary>Holds the request limit of the public routes, <c>RateLimits:Policies:public</c>.</summary>
    internal const string PublicRateLimitPolicy = "public";

    private const int PublicRequestsPerMinute = 3000;

    private static readonly string[] PublicRoutePrefixes = ["api/public/", "api/catalogue/"];

    /// <summary>Registers Catalogue's PostgreSQL storage in the product database (<c>ConnectionStrings:Database</c>, filled
    /// per target by Wheelhouse): the <c>catalogue</c> migration set, the EF context that maps it, its readiness check on
    /// <c>/health</c>, and the import of the retired SQLite store with the gate that holds catalogue routes until it
    /// ran.</summary>
    /// <remarks>Every value resolves from the final configuration, so a test host's settings decide.</remarks>
    private static WebApplicationBuilder AddCatalogueDatabase(this WebApplicationBuilder builder)
    {
        // The configured string, not the data source's: a data source drops the password from its own copy.
        static string ConnectionString(IServiceProvider provider) =>
            provider.GetRequiredService<IConfiguration>().GetConnectionString(CatalogueDatabaseConstants.ConnectionStringName)
            ?? throw new InvalidOperationException($"ConnectionStrings:{CatalogueDatabaseConstants.ConnectionStringName} is required.");
        builder.Services.AddSingleton(provider => NpgsqlDataSource.Create(ConnectionString(provider)));
        builder.Services.AddKeyedSingleton<IDbConnectionFactory>(CatalogueDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DataSourceConnectionFactory(provider.GetRequiredService<NpgsqlDataSource>()));
        builder.Services.AddKeyedSingleton(CatalogueDatabaseConstants.MigrationSetName, static (provider, _) =>
            new DatabaseSettings { ConnectionString = ConnectionString(provider) });
        builder.Services.AddDatabaseBespokeMigrationSet(
            CatalogueDatabaseConstants.MigrationSetName,
            static _ => new EmbeddedResourceMigrationBroker(typeof(OcharoCatalogueDbContext).Assembly, CatalogueDatabaseConstants.MigrationResourcePrefix),
            static migration =>
            {
                migration.SchemaName = CatalogueDatabaseConstants.Schema;
                migration.SchemaOwner = "product";
                migration.AdvisoryLockId = CatalogueDatabaseConstants.AdvisoryLockId;
                migration.Version = BuildIdentity.MigrationVersion;
                migration.Release = BuildIdentity.MigrationRelease;
            });
        builder.Services.AddDbContext<OcharoCatalogueDbContext>((provider, options) =>
            options.UseNpgsql(provider.GetRequiredService<NpgsqlDataSource>()));
        builder.Services.AddHealthChecks().AddDatabaseReadinessCheck<OcharoCatalogueDbContext>();

        builder.Services.AddSingleton<LegacySqliteSettings>(LegacySettings);
        builder.Services.AddSingleton<LegacySqliteImport>();
        return builder;
    }

    /// <summary>Resolves where the retired SQLite store and key ring sit: <c>LegacySqlite:{Path,KeysPath}</c>, else the
    /// paths the SQLite release used — <c>{Catalogue:DataRoot}/ocharo-catalogue.db</c> and <c>DataProtection:KeysPath</c>,
    /// else <c>{Catalogue:DataRoot}/keys</c> — relative to the content root.</summary>
    private static LegacySqliteSettings LegacySettings(IServiceProvider provider)
    {
        var configuration = provider.GetRequiredService<IConfiguration>();
        var contentRoot = provider.GetRequiredService<IHostEnvironment>().ContentRootPath;
        var dataRoot = provider.GetRequiredService<IOptions<CatalogueOptions>>().Value.DataRoot;
        string Rooted(string path) => Path.GetFullPath(Path.IsPathRooted(path) ? path : Path.Combine(contentRoot, path));
        static string? Set(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
        var section = configuration.GetSection(LegacySqliteSettings.SectionName);
        return new LegacySqliteSettings
        {
            Path = Rooted(Set(section["Path"]) ?? Path.Combine(dataRoot, "ocharo-catalogue.db")),
            KeysPath = Rooted(Set(section["KeysPath"]) ?? Set(configuration["DataProtection:KeysPath"]) ?? Path.Combine(dataRoot, "keys")),
        };
    }

    /// <summary>Registers catalogue settings, repositories, media, import and the foundation services the handlers
    /// share.</summary>
    private static WebApplicationBuilder AddCatalogue(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedSettings<CatalogueOptions>(builder.Configuration, CatalogueOptions.Section,
            rules => rules
                .ValidateSetting(nameof(CatalogueOptions.DataRoot), "required",
                    options => !string.IsNullOrWhiteSpace(options.DataRoot),
                    "Catalogue:DataRoot is required: it names the blob data folder.")
                .ValidateSetting(nameof(CatalogueOptions.MaximumImageBytes), "range",
                    options => options.MaximumImageBytes > 0,
                    "Catalogue:MaximumImageBytes must be above zero.")
                .ValidateSetting(nameof(CatalogueOptions.PreviewSize), "range",
                    options => options.PreviewSize > 0,
                    "Catalogue:PreviewSize must be above zero.")
                .ValidateSetting(nameof(CatalogueOptions.TrustedOrigins), "origin",
                    options => options.TrustedOrigins.All(IsHttpsOrigin),
                    "Catalogue:TrustedOrigins takes HTTPS origins only: scheme and authority, no path or slash."));
        var contentRoot = builder.Environment.ContentRootPath;
        // Resolve options lazily so late host/test configuration overrides still apply.
        builder.Services.AddSingleton<IBlobRepository>(provider =>
        {
            var dataRoot = provider.GetRequiredService<IOptions<CatalogueOptions>>().Value.DataRoot;
            var root = Path.IsPathRooted(dataRoot) ? dataRoot : Path.Combine(contentRoot, dataRoot);
            return new LocalFileBlobRepository(Path.Combine(root, "blobs"));
        });
        builder.Services.AddScoped<ICatalogueRepository, CatalogueRepository>();
        builder.Services.AddScoped<IDesignRepository, CatalogueDesignRepository>();
        builder.Services.AddScoped<IProductReleaseRepository, ProductReleaseRepository>();
        builder.AddCatalogueFiles();
        builder.Services.AddSingleton<IDesignArtifactValidator, DesignArtifactValidator>();
        builder.Services.AddScoped<ICatalogueCaller, HttpCatalogueCaller>();
        builder.Services.AddScoped<CatalogueSettingsService>();
        builder.Services.AddScoped<ProductDetailService>();
        builder.Services.AddScoped<ProductSaveService>();
        builder.Services.AddScoped<CollectionSaveService>();
        builder.Services.AddScoped<DesignSaveService>();
        builder.Services.AddScoped<MediaAccessService>();
        builder.Services.AddScoped<MediaVerificationService>();
        builder.Services.AddScoped<ReleasePreparationService>();
        builder.Services.AddScoped<ReleaseAssetService>();
        builder.Services.AddSingleton<ProductReleaseCache>();
        builder.Services.AddScoped<LatestProductReleaseService>();
        builder.Services.AddScoped<ProductReleaseDraftService>();
        builder.Services.AddScoped<EarlierProductReleaseService>();
        builder.Services.AddScoped<ProductReleasePublicationService>();
        builder.Services.AddScoped<EarlierBuildDraftService>();
        builder.Services.AddScoped<SystemProductReleaseService>();
        builder.AddProductReleaseRetention();
        builder.Services.AddScoped<WorkspaceImportService>();
        return builder;
    }

    /// <summary>Registers the periodic deletion of what old product releases show.</summary>
    private static WebApplicationBuilder AddProductReleaseRetention(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedSettings<ProductReleaseSettings>(
            builder.Configuration,
            ProductReleaseSettings.SectionName,
            rules => rules
                .ValidateSetting(nameof(ProductReleaseSettings.KeptSnapshotCount), "range",
                    settings => settings.KeptSnapshotCount > 0,
                    "ProductReleases:KeptSnapshotCount must be above zero: the live release always keeps its content.")
                .ValidateSetting(nameof(ProductReleaseSettings.SnapshotRetention), "range",
                    settings => settings.SnapshotRetention >= TimeSpan.Zero
                        && settings.SnapshotRetention <= TimeSpan.FromDays(36_500),
                    "ProductReleases:SnapshotRetention must be from zero to 36500 days.")
                .ValidateSetting(nameof(ProductReleaseSettings.SnapshotSweepInterval), "range",
                    settings => settings.SnapshotSweepInterval >= TimeSpan.Zero,
                    "ProductReleases:SnapshotSweepInterval must be zero (off) or above."));
        builder.Services.AddScoped<ProductReleaseRetentionService>();
        builder.Services.AddPeriodicJob<ProductReleaseRetentionService>(
            "product_release_retention",
            (retention, ct) => retention.SweepAsync(ct),
            (options, services) =>
                options.Interval = services.GetRequiredService<ProductReleaseSettings>().SnapshotSweepInterval);
        return builder;
    }

    // The boundary matches an Origin header as scheme and authority, so any other spelling would never match.
    private static bool IsHttpsOrigin(string? origin) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.UserInfo.Length == 0
        && string.Equals(uri.GetLeftPart(UriPartial.Authority), origin, StringComparison.OrdinalIgnoreCase);

    /// <summary>Registers the mediator over the Infrastructure handlers and maps a failed save to a problem.</summary>
    private static WebApplicationBuilder AddMediator(this WebApplicationBuilder builder)
    {
        var handlers = typeof(InfrastructureAssembly).Assembly;
        builder.Services
            .AddMediator(handlers)
            .AddFluentValidatorsFromAssemblies(handlers)
            .AddMediatorValidatingInterceptor();

        // The later rule decides, so a clash the SDK would call a plain conflict answers the busy one with its reason.
        builder.Services.AddDbExceptionMapping();
        builder.Services.AddExceptionMappingRule<PostgresBusyExceptionMappingRule>();

        return builder;
    }

    /// <summary>
    /// Registers the public runtime settings the SPA reads at startup: the Ocharo app and site addresses.
    /// </summary>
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

    /// <summary>Registers the HTTP error boundary (problem details for every client, <c>no-store</c> errors), the
    /// catalogue's error statuses and controllers on the SDK wire contract, which keeps dictionary keys such as size
    /// labels as written.</summary>
    private static WebApplicationBuilder AddControllers(this WebApplicationBuilder builder)
    {
        builder.Services.AddHttpProblemDetails();
        builder.Services.AddControllersWithSdkJson();
        return builder;
    }

    /// <summary>Registers the request limit of the public routes; a target overrides any part of it.</summary>
    /// <remarks>How the number was chosen is in <c>OcharoCatalogue.Api.md</c>.</remarks>
    private static WebApplicationBuilder AddPublicRateLimit(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<RateLimitSettings>()
            .PostConfigure<IConfiguration>((limits, configuration) =>
            {
                limits.Policies.TryAdd(PublicRateLimitPolicy, new RateLimitPolicySettings());
                var policy = limits.Policies[PublicRateLimitPolicy];
                var section = configuration.GetSection(
                    $"{RateLimitSettings.SectionName}:Policies:{PublicRateLimitPolicy}");

                // The SDK's own defaults would otherwise fill what a target that sets one part leaves out.
                if (string.IsNullOrEmpty(section[nameof(policy.PermitLimit)]))
                {
                    policy.PermitLimit = PublicRequestsPerMinute;
                }

                // A signed-in member is counted alone, so an office's work never uses up its address.
                if (string.IsNullOrEmpty(section[nameof(policy.PartitionBy)]))
                {
                    policy.PartitionBy = "User";
                }
            })
            .Validate(
                limits => limits.Policies.Values.All(policy =>
                    policy.PermitLimit > 0 && policy.Window > TimeSpan.Zero),
                "Every RateLimits:Policies entry needs a PermitLimit and a Window above zero.");
        builder.Services.AddSingleton<PublicAddressTracker>();
        return builder;
    }

    /// <summary>Maps the controllers and limits every catalogue route that needs no session.</summary>
    private static WebApplication MapCatalogueControllers(this WebApplication app)
    {
        app.MapControllers().Add(endpoint =>
        {
            if (endpoint is RouteEndpointBuilder { RoutePattern.RawText: { } route }
                && PublicRoutePrefixes.Any(prefix => route.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                && endpoint.Metadata.OfType<IAllowAnonymous>().Any())
            {
                endpoint.Metadata.Add(new EnableRateLimitingAttribute(PublicRateLimitPolicy));
            }
        });
        return app;
    }

    /// <summary>Configures Catalogue's own HTTP boundary, ahead of sign-in and of the request limit.</summary>
    /// <remarks>Response headers, the cross-origin write refusal, and the 503 of a waiting SQLite store.</remarks>
    private static IApplicationBuilder UseCatalogueBoundary(this IApplicationBuilder app)
    {
        return app.UseMiddleware<CatalogueHttpBoundaryMiddleware>()
            .UseMiddleware<LegacyStoreGateMiddleware>()
            .UseMiddleware<PublicNetworkMiddleware>();
    }

    /// <summary>Registers the image and artifact stores, on WoD Files when <c>Files:BaseUrl</c> is set.</summary>
    /// <remarks>Described in <c>engineering/research/files-adoption.md</c> #24 and #26.</remarks>
    private static WebApplicationBuilder AddCatalogueFiles(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedSettings<FilesSettings>(builder.Configuration, FilesSettings.SectionName,
            rules => rules.ValidateSetting(nameof(FilesSettings.BaseUrl), "url",
                settings => string.IsNullOrEmpty(settings.BaseUrl) || settings.BaseAddress is not null,
                "Files:BaseUrl must be an absolute http or https address."));
        builder.Services.AddFilesClient(_ => { });

        // Calls act for the signed-in person by token exchange with this host's own Identity client, else as the host.
        var filesClient = builder.Services.AddOptions<FilesClientOptions>();
        filesClient.Configure<IConfiguration, FilesSettings>((files, configuration, settings) =>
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
        builder.Services.AddSingleton<FileLinkRepository>();
        builder.Services.AddScoped<FileLinkService>();
        builder.Services.AddScoped<MediaStore>();
        builder.Services.AddScoped<FilesMediaStore>();
        builder.Services.AddScoped<FilesMediaBackfillService>();
        builder.Services.AddScoped<IMediaStore>(provider => UsesFiles(provider)
            ? provider.GetRequiredService<FilesMediaStore>()
            : provider.GetRequiredService<MediaStore>());
        builder.Services.AddSingleton<PagePreviewStore>();
        builder.Services.AddScoped<LocalReleaseAssetStore>();
        builder.Services.AddScoped<FilesReleaseAssetStore>();
        builder.Services.AddScoped<IReleaseAssetStore>(provider => UsesFiles(provider)
            ? provider.GetRequiredService<FilesReleaseAssetStore>()
            : provider.GetRequiredService<LocalReleaseAssetStore>());
        return builder;
    }

    /// <summary>Tells whether this run stores product images and release artifacts in WoD Files.</summary>
    private static bool UsesFiles(IServiceProvider provider) =>
        provider.GetRequiredService<FilesSettings>().BaseAddress is not null;

    /// <summary>
    /// Fills the file ids the migration made; an unreachable Files leaves those files on local bytes, never the boot.
    /// </summary>
    private static async Task BackfillFileIdsAsync(this IServiceProvider services, ILogger logger)
    {
        try
        {
            await services.GetRequiredService<FilesMediaBackfillService>().RunAsync(CancellationToken.None);
        }
        catch (Exception exception) when (exception is HttpRequestException or TaskCanceledException or InvalidOperationException)
        {
            LogFilesUnreachable(logger, exception);
        }
    }

    /// <summary>Readies the store before the first request: its level, file ids, seed and product release.</summary>
    /// <remarks>A failure stops the boot, and the next one starts over.</remarks>
    private static async Task InitializeCatalogueAsync(this WebApplication app)
    {
        await app.Services.MigrateBespokeOnStartupAsync(app.Lifetime.ApplicationStopping);

        using var scope = app.Services.CreateScope();
        if (scope.ServiceProvider.GetRequiredService<LegacySqliteSettings>().IsWaiting)
        {
            // A seed or a backfill would write rows the copy then refuses as diverged.
            LogStorageWaits(app.Logger);
            return;
        }

        if (UsesFiles(scope.ServiceProvider))
            await scope.ServiceProvider.BackfillFileIdsAsync(app.Logger);
        await SeedWhenEmptyAsync(scope.ServiceProvider, app.Logger);

        // Before the first request: a feed answered without a release would look like every product was taken down.
        await scope.ServiceProvider.GetRequiredService<SystemProductReleaseService>()
            .EnsureAsync(app.Lifetime.ApplicationStopping);
    }

    /// <summary>Imports the configured product records into an empty catalogue, when that is switched on.</summary>
    private static async Task SeedWhenEmptyAsync(IServiceProvider services, ILogger logger)
    {
        var options = services.GetRequiredService<IOptions<CatalogueOptions>>().Value;
        if (!options.SeedOnEmpty || string.IsNullOrWhiteSpace(options.SourceRoot)
            || !Directory.Exists(options.SourceRoot)) return;
        var repository = services.GetRequiredService<ICatalogueRepository>();
        if ((await repository.GetProductsAsync(CancellationToken.None)).Count > 0) return;

        var imported = await services.GetRequiredService<WorkspaceImportService>()
            .ImportAsync(new ImportInput(), CancellationToken.None);
        imported.Match(
            success =>
            {
                var report = success.Data;
                LogSeeded(logger, report.SourceRoot, report.Created, report.ImagesStored, report.Warnings.Count);
                return true;
            },
            failure =>
            {
                LogSeedRefused(logger, failure.Error.Message);
                return false;
            });
    }

    [LoggerMessage(EventId = 8280, Level = LogLevel.Warning,
        Message = "Runtime config left out {Settings}; each must be a plain HTTPS address")]
    private static partial void LogRuntimeConfigRejected(ILogger logger, string settings);

    [LoggerMessage(EventId = 8281, Level = LogLevel.Warning,
        Message = "File ids stayed unfilled; WoD Files could not be reached at boot")]
    private static partial void LogFilesUnreachable(ILogger logger, Exception exception);

    [LoggerMessage(EventId = 8282, Level = LogLevel.Warning,
        Message = "The retired SQLite store waits for `import-sqlite`; catalogue routes answer 503 until it runs")]
    private static partial void LogStorageWaits(ILogger logger);

    [LoggerMessage(EventId = 8283, Level = LogLevel.Information,
        Message = "Catalogue seeded from {Root}: {Created} products, {Images} images, {Warnings} warnings")]
    private static partial void LogSeeded(ILogger logger, string root, int created, int images, int warnings);

    [LoggerMessage(EventId = 8284, Level = LogLevel.Warning, Message = "Catalogue was not seeded: {Message}")]
    private static partial void LogSeedRefused(ILogger logger, string message);
}
