using System.Text.Json;
using BrandWorkspace.Application.Foundation.Repositories;
using BrandWorkspace.Infrastructure.Foundation.Jobs;
using BrandWorkspace.Infrastructure.Foundation.Services;
using BrandWorkspace.Infrastructure.Foundation.Settings;
using BrandWorkspace.Persistence.Foundation.Repositories;
using Hangfire;
using Hangfire.PostgreSql;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Configuration.EnvironmentVariables;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System.Data.Common;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.Dapper;
using WoD.Sdk.Beta.Be.Foundation.Configuration;
using WoD.Sdk.Beta.Be.Foundation.Options;
using WoD.Sdk.Beta.Be.Jobs.Core;
using WoD.Sdk.Beta.Be.Jobs.Hangfire;

namespace BrandWorkspace.Worker.Configurations;

public static partial class HostConfiguration
{
    /// <summary>
    /// Registers the optional target and local settings files, then the permitted database deployment input.
    /// </summary>
    private static HostApplicationBuilder AddExplicitEnvironment(this HostApplicationBuilder builder)
    {
        builder.AddSettingsFiles();
        EnvironmentVariablesConfigurationSource[] environmentSources = builder.Configuration.Sources
            .OfType<EnvironmentVariablesConfigurationSource>()
            .ToArray();
        foreach (var source in environmentSources)
            builder.Configuration.Sources.Remove(source);
        if (Environment.GetEnvironmentVariable("ConnectionStrings__Database") is { } connection)
        {
            builder.Configuration.AddInMemoryCollection(
                new Dictionary<string, string?> { ["ConnectionStrings:Database"] = connection });
        }
        return builder;
    }

    /// <summary>Registers the PostgreSQL pool, the SDK connection factory and Dapper's conventions.</summary>
    private static HostApplicationBuilder AddPostgresDatabase(this HostApplicationBuilder builder)
    {
        var connection = builder.Configuration.GetConnectionString("Database")
            ?? throw new InvalidOperationException("ConnectionStrings:Database is required.");
        builder.Services.AddSingleton(_ => NpgsqlDataSource.Create(connection));
        builder.Services.AddSingleton<DbDataSource>(services => services.GetRequiredService<NpgsqlDataSource>());
        builder.Services.AddDataSourceConnectionFactory();
        builder.Services.AddDapperConventions();
        return builder;
    }

    /// <summary>Registers explicit durable execution or a client without hosted job processing.</summary>
    private static HostApplicationBuilder AddFoundation(this HostApplicationBuilder builder, bool executeJobs)
    {
        builder.Services.AddSingleton<IFoundationRepository, FoundationRepository>();
        var connection = builder.Configuration.GetConnectionString("Database")!;
        builder.AddWorkerSettings();
        // Hangfire takes its cadence while the host composes.
        var worker = builder.Configuration.GetSection(WorkerSettings.SectionName).Get<WorkerSettings>()
            ?? new WorkerSettings();
        // The executing worker owns the queue's schema: Hangfire's own idempotent installer creates or upgrades it as
        // the storage is built. A client-only CLI run never changes the schema.
        void ConfigureStorage(IGlobalConfiguration configuration)
        {
            configuration.UsePostgreSqlStorage(
                storage => storage.UseNpgsqlConnection(connection),
                new PostgreSqlStorageOptions
                {
                    PrepareSchemaIfNecessary = executeJobs,
                    QueuePollInterval = worker.QueuePollInterval,
                });
        }
        if (executeJobs)
        {
            builder.Services.AddHangfireJobs(ConfigureStorage, options =>
            {
                options.WorkerCount = worker.WorkerCount;
                options.Queues.Add("foundation");
            });
            builder.Services.AddTransient<DiagnosticProbeJob>();
            builder.AddWorkerHeartbeat();
        }
        else
        {
            // The SDK currently couples client and server. Its underlying public client API starts no server.
            builder.Services.AddHangfire(configuration =>
            {
                configuration.SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
                    .UseSimpleAssemblyNameTypeSerializer().UseRecommendedSerializerSettings();
                ConfigureStorage(configuration);
            });
            builder.Logging.ClearProviders();
        }
        return builder;
    }

    /// <summary>Registers the <c>Worker</c> settings and the rules a worker's start holds them to.</summary>
    private static void AddWorkerSettings(this HostApplicationBuilder builder) =>
        builder.Services.AddValidatedSettings<WorkerSettings>(
            builder.Configuration,
            WorkerSettings.SectionName,
            rules => rules
                .ValidateSetting(
                    nameof(WorkerSettings.HeartbeatInterval),
                    "positive",
                    settings => settings.HeartbeatInterval > TimeSpan.Zero,
                    "Worker:HeartbeatInterval must be above zero.")
                .ValidateSetting(
                    nameof(WorkerSettings.HeartbeatStaleAfter),
                    "above-interval",
                    settings => settings.HeartbeatStaleAfter > settings.HeartbeatInterval,
                    "Worker:HeartbeatStaleAfter must be above Worker:HeartbeatInterval.")
                .ValidateSetting(
                    nameof(WorkerSettings.HeartbeatRetention),
                    "above-stale",
                    settings => settings.HeartbeatRetention > settings.HeartbeatStaleAfter,
                    "Worker:HeartbeatRetention must be above Worker:HeartbeatStaleAfter.")
                .ValidateSetting(
                    nameof(WorkerSettings.QueuePollInterval),
                    "positive",
                    settings => settings.QueuePollInterval > TimeSpan.Zero,
                    "Worker:QueuePollInterval must be above zero.")
                .ValidateSetting(
                    nameof(WorkerSettings.WorkerCount),
                    "positive",
                    settings => settings.WorkerCount > 0,
                    "Worker:WorkerCount must be above zero."));

    /// <summary>Registers the heartbeat this worker records on its configured interval.</summary>
    private static void AddWorkerHeartbeat(this HostApplicationBuilder builder)
    {
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<WorkerHeartbeatService>();
        builder.Services.AddPeriodicJob<WorkerHeartbeatService>(
            "worker_heartbeat",
            (heartbeat, cancellationToken) => heartbeat.RecordAsync(cancellationToken),
            (options, services) =>
            {
                var settings = services.GetRequiredService<WorkerSettings>();
                options.Interval = settings.HeartbeatInterval;
                options.PassTimeout = settings.HeartbeatStaleAfter;
                // A failed beat keeps the cadence: backing off would read as stale after the database returns.
                options.MaxFailureBackoff = TimeSpan.Zero;
            });
    }

    /// <summary>Requires Desk's schema, which <c>migrate</c> applies, before the worker or a command runs.</summary>
    private static async Task<IHost> ConfigureFoundationAsync(this IHost host)
    {
        var repository = host.Services.GetRequiredService<IFoundationRepository>();
        if (!await repository.IsReadyAsync(CancellationToken.None))
        {
            throw new InvalidOperationException(
                "Database schema is not ready; run the API's migrate command first.");
        }
        return host;
    }

    /// <summary>Runs diagnostic CLI operations or starts durable job execution.</summary>
    public static async Task<int> RunCommandOrHostAsync(this IHost host, string[] args)
    {
        var repository = host.Services.GetRequiredService<IFoundationRepository>();
        if (args.Length == 0)
        {
            await host.RunAsync();
            return 0;
        }
        if (args is ["--enqueue-probe"])
        {
            var probeId = Guid.NewGuid();
            var client = host.Services.GetRequiredService<IBackgroundJobClient>();
            var enqueuedJobId = client.Enqueue<DiagnosticProbeJob>(
                job => job.ExecuteAsync(probeId, CancellationToken.None));
            Console.WriteLine(JsonSerializer.Serialize(new { jobId = enqueuedJobId, probeId }));
            return 0;
        }
        if (args is ["--probe-status", var jobId])
        {
            var storage = host.Services.GetRequiredService<JobStorage>();
            using var connection = storage.GetConnection();
            var data = connection.GetJobData(jobId);
            if (data is null)
            {
                Console.WriteLine(JsonSerializer.Serialize(new { jobId, state = "missing" }));
                return 2;
            }
            if (data.Job.Type != typeof(DiagnosticProbeJob))
                throw new ArgumentException("Job is not a foundation diagnostic probe.");
            var probeId = (Guid)data.Job.Args[0];
            var completedAtUtc = await repository.GetProbeAsync(probeId, CancellationToken.None);
            Console.WriteLine(JsonSerializer.Serialize(new { jobId, probeId, state = data.State, completedAtUtc }));
            return 0;
        }
        Console.Error.WriteLine("Usage: [--enqueue-probe | --probe-status <jobId>]");
        return 2;
    }
}
