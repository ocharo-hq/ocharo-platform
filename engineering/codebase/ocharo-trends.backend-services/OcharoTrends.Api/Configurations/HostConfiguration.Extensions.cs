using System.Security.Claims;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Npgsql;
using OcharoTrends.Api.Access;
using OcharoTrends.Api.SystemStatus;
using OcharoTrends.Api.Trends;
using OcharoTrends.Application.Trends.Repositories;
using OcharoTrends.Infrastructure.Trends.Services;
using OcharoTrends.Persistence.Trends.Repositories;
using WoD.Sdk.Beta.Be.Caching.Postgres;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Identity.Authorization;
using WoD.Sdk.Beta.Be.Identity.Bff;
using WoD.Sdk.Beta.Be.Identity.Core.Organizations;
using WoD.Sdk.Beta.Be.Meta;

namespace OcharoTrends.Api.Configurations;

public static partial class HostConfiguration
{
    /// <summary>Registers the intake and published guides read from the configured files.</summary>
    private static WebApplicationBuilder AddTrendLibrary(this WebApplicationBuilder builder)
    {
        builder.Services.AddSingleton(provider => new TrendLibrary(
            provider.GetRequiredService<IConfiguration>(), provider.GetRequiredService<IHostEnvironment>()));
        return builder;
    }

    /// <summary>Registers sign-in, review policies and storage; none of them for a local public preview.</summary>
    private static WebApplicationBuilder AddReviewAccess(this WebApplicationBuilder builder)
    {
        var configuration = builder.Configuration;
        var database = configuration.GetConnectionString("Database");
        var identityConfigured = configuration.GetSection("Identity:Client").Exists();
        var organizationConfigured = configuration["Trends:OrganizationId"] is not null;
        var organizationValid = Guid.TryParse(configuration["Trends:OrganizationId"], out var organization)
            && organization != Guid.Empty;

        if (builder.Environment.IsDevelopment() && !identityConfigured && !organizationConfigured
            && string.IsNullOrWhiteSpace(database))
        {
            builder.Services.AddSingleton(new ReviewAccess(Guid.Empty, false));
            return builder;
        }

        if (string.IsNullOrWhiteSpace(database) || !identityConfigured || !organizationValid)
            throw new InvalidOperationException("Configure ConnectionStrings:Database, Identity:Client and Trends:OrganizationId together to enable review.");

        builder.Services.AddSingleton(new ReviewAccess(organization, true));
        builder.Services.AddIdentityBff(options => options.CookieName = "__Host-ocharo-trends");
        builder.Services.AddDefaultDenyAuthorization(BffAuthenticationSchemeConstants.Cookie);
        builder.Services.AddAuthorizationBuilder()
            .AddPolicy(ReviewAccess.MemberPolicy, policy => policy.RequireAuthenticatedUser().RequireAssertion(context =>
                Guid.TryParse(context.User.FindFirstValue(OrganizationClaimTypeConstants.Id), out var activeOrganization)
                && activeOrganization == organization
                && context.User.GetOrganizationRole(organization) is not null))
            .AddPolicy(ReviewAccess.EditorPolicy, policy => policy.RequireAuthenticatedUser()
                .RequirePermission(ReviewAccess.EditPermission)
                .RequireAssertion(context => !string.IsNullOrWhiteSpace(ReviewAccess.Subject(context.User))));

        builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(database));
        builder.Services.AddSingleton<IReviewRepository, ReviewStore>();
        builder.Services.AddKeyedSingleton<IDbConnectionFactory>("trends", static (provider, _) =>
            new DataSourceConnectionFactory(provider.GetRequiredService<NpgsqlDataSource>()));
        builder.Services.AddKeyedSingleton("trends", (_, _) => new DatabaseSettings { ConnectionString = database });
        builder.Services.AddDatabaseBespokeMigrationSet("trends", static _ =>
            new EmbeddedResourceMigrationBroker(typeof(ReviewStore).Assembly, "OcharoTrends/Migrations/"), migration =>
            {
                migration.SchemaName = "trends";
                migration.SchemaOwner = "product";
                migration.AdvisoryLockId = 8_440_001;
                migration.Version = BuildIdentity.MigrationVersion;
                migration.Release = BuildIdentity.MigrationRelease;
            });
        builder.Services.AddPostgresDistributedCache(options =>
        {
            options.Schema = "trends_cache";
            options.ConnectionString = database;
        });
        builder.Services.AddDataProtection().SetApplicationName($"ocharo-trends:{builder.Environment.EnvironmentName}");
        builder.Services.AddOptions<KeyManagementOptions>().Configure<NpgsqlDataSource>((options, dataSource) =>
            options.XmlRepository = new TrendsKeyRepository(dataSource));
        return builder;
    }

    /// <summary>Configures the SDK pipeline with the session, then the status and Trends routes.</summary>
    private static WebApplication ConfigureHttpSurface(this WebApplication app)
    {
        var access = app.Services.GetRequiredService<ReviewAccess>();
        app.UseApiDefaults(pipeline => pipeline.UseReviewAccess(access));
        app.MapStatus();
        app.MapTrends(access);
        return app;
    }

    /// <summary>Configures uncached session and review answers, then the BFF when review is enabled.</summary>
    private static void UseReviewAccess(this IApplicationBuilder app, ReviewAccess access)
    {
        app.Use(async (context, next) =>
        {
            if (context.Request.Path.StartsWithSegments("/api/identity") || context.Request.Path.StartsWithSegments("/api/trends/review"))
                context.Response.Headers.CacheControl = "no-store";
            await next(context);
        });
        if (access.Enabled)
            app.UseIdentityBff();
    }
}
