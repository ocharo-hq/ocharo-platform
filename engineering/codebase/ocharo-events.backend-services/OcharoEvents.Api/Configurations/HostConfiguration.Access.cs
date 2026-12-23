using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.Extensions.Primitives;
using Npgsql;
using OcharoEvents.Api.Access.Extensions;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Persistence;
using WoD.Sdk.Beta.Be.Caching.Postgres;
using WoD.Sdk.Beta.Be.Identity.Authorization;
using WoD.Sdk.Beta.Be.Identity.Bff;

namespace OcharoEvents.Api.Configurations;

public static partial class HostConfiguration
{
    /// <summary>Holds the Data Protection application name used when a host sets none.</summary>
    private const string DataProtectionApplicationName = "ocharo-events";

    /// <summary>Registers sign-in through Ocharo's Identity (BFF), default deny and the session key ring.</summary>
    /// <remarks>Sessions and keys live in the product database (<c>Access/Access.md</c>).</remarks>
    /// <param name="builder">The host builder.</param>
    /// <returns>The same builder.</returns>
    private static WebApplicationBuilder AddAccess(this WebApplicationBuilder builder)
    {
        builder.Services.AddIdentityBff();
        builder.Services.AddPostgresDistributedCache(options => options.Schema = EventsDatabaseConstants.CacheSchema);
        builder.Services.AddOptions<PostgresDistributedCacheOptions>().Configure<IConfiguration>((options, configuration) =>
            options.ConnectionString = configuration.GetConnectionString(EventsDatabaseConstants.ConnectionStringName) ?? string.Empty);
        builder.Services.AddDefaultDenyAuthorization(BffAuthenticationSchemeConstants.Cookie);
        builder.Services.AddDataProtection();
        builder.Services.AddOptions<KeyManagementOptions>().Configure<NpgsqlDataSource>((options, dataSource) =>
            options.XmlRepository = new PostgresXmlRepository(dataSource));
        builder.Services.AddOptions<DataProtectionOptions>().Configure<IConfiguration>((options, configuration) =>
            options.ApplicationDiscriminator = configuration["DataProtection:ApplicationName"] is { Length: > 0 } name
                ? name
                : DataProtectionApplicationName);
        return builder;
    }

    /// <summary>Adds the session pipeline: uncached HTTPS-only organization routes, then the BFF.</summary>
    /// <param name="app">The pipeline, after routing.</param>
    /// <returns>The same pipeline.</returns>
    private static IApplicationBuilder UseAccess(this IApplicationBuilder app)
    {
        app.Use(async (context, next) =>
        {
            var path = context.Request.Path;
            if (path.StartsWithSegments("/api/identity") || path.StartsWithSegments("/api/organizations"))
            {
                context.Response.OnStarting(() =>
                {
                    // A route that states its own caching keeps it, as the event image redirect does.
                    if (!StringValues.IsNullOrEmpty(context.Response.Headers.CacheControl))
                        return Task.CompletedTask;
                    context.Response.Headers.CacheControl = "no-store";
                    context.Response.Headers.Pragma = "no-cache";
                    return Task.CompletedTask;
                });
                if (!context.Request.IsHttps)
                {
                    await context.WriteProblemAsync(OcharoEventsErrors.HttpsRequired());
                    return;
                }
            }
            await next(context);
        });
        app.UseIdentityBff();
        return app;
    }
}
