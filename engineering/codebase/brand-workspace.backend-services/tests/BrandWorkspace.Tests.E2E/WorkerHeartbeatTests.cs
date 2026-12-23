using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Application.Foundation.Repositories;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Npgsql;
using Testcontainers.PostgreSql;
using WoD.Sdk.Beta.Be.Testing;
using WoD.Sdk.Beta.Be.Testing.Containers.Postgres;
using Xunit;
using WorkerConfiguration = BrandWorkspace.Worker.Configurations.HostConfiguration;

namespace BrandWorkspace.Tests.E2E;

/// <summary>The jobs worker's heartbeat follows its cadence settings and prunes the rows of earlier starts.</summary>
public sealed class WorkerHeartbeatTests : IAsyncLifetime
{
    private readonly PostgresFixture database =
        new(new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build());

    private NpgsqlDataSource dataSource = null!;

    public async Task InitializeAsync()
    {
        await database.StartAsync();
        var migrated = await DeskTestHost.MigrateAsync(database.ConnectionString);
        migrated.Exit.Should().Be(0, migrated.Error);
        dataSource = NpgsqlDataSource.Create(database.ConnectionString);
    }

    public async Task DisposeAsync()
    {
        await dataSource.DisposeAsync();
        await database.DisposeAsync();
    }

    [Fact]
    public async Task Heartbeat_ShouldPruneTheRowsSilentForLongerThanTheRetention()
    {
        await SeedAsync("gone", "2 days");
        await SeedAsync("recent", "1 hour");
        await using var factory = ConfiguredDeskHost.Create(database.ConnectionString);
        var repository = factory.Services.GetRequiredService<IFoundationRepository>();

        await repository.RecordHeartbeatAsync("current", TimeSpan.FromDays(1), CancellationToken.None);

        (await WorkersAsync()).Should().Equal("current", "recent");
    }

    [Fact]
    public async Task Worker_ShouldBeatAtItsConfiguredInterval_AndPruneByItsRetention()
    {
        await SeedAsync("gone", "1 minute");
        using var worker = Worker(executeJobs: true, new()
        {
            ["Worker:HeartbeatInterval"] = "00:00:00.200",
            ["Worker:HeartbeatStaleAfter"] = "00:00:01",
            ["Worker:HeartbeatRetention"] = "00:00:05",
        });
        var repository = worker.Services.GetRequiredService<IFoundationRepository>();
        await worker.StartAsync();
        try
        {
            var first = await PollingExtensions.UntilAsync(
                WorkersAsync,
                workers => workers is [var only] && only != "gone",
                timeout: TimeSpan.FromSeconds(10));
            first.Should().ContainSingle().Which.Should().NotBe("gone");
            var beat = await repository.GetLastHeartbeatAsync(CancellationToken.None);
            var next = await PollingExtensions.UntilAsync(
                () => repository.GetLastHeartbeatAsync(CancellationToken.None),
                seen => seen > beat,
                timeout: TimeSpan.FromSeconds(3));
            next.Should().BeAfter(beat!.Value, "the default interval of five seconds would not beat again this soon");
        }
        finally { await worker.StopAsync(); }
    }

    [Theory]
    [InlineData(null, "stale")]
    [InlineData("00:10:00", "healthy")]
    public async Task Status_ShouldReadTheWorkerByTheConfiguredStaleness(string? staleAfter, string state)
    {
        await SeedAsync("quiet", "5 minutes");
        var settings = new Dictionary<string, string?>();
        if (staleAfter is not null) settings["Worker:HeartbeatStaleAfter"] = staleAfter;
        await using var factory = ConfiguredDeskHost.Create(database.ConnectionString, settings);
        using var client = factory.CreateClient();

        var status = await client.GetFromJsonAsync<JsonElement>("/api/system/status");

        status.GetProperty("worker").GetProperty("state").GetString().Should().Be(state);
    }

    [Theory]
    [InlineData("Worker:HeartbeatStaleAfter", "00:00:05")]
    [InlineData("Worker:HeartbeatRetention", "00:00:30")]
    [InlineData("Worker:QueuePollInterval", "00:00:00")]
    public async Task Worker_ShouldRefuseToStart_WhenItsSettingsContradictEachOther(string key, string value)
    {
        using var worker = Worker(executeJobs: false, new() { [key] = value });

        var start = () => worker.StartAsync();

        (await start.Should().ThrowAsync<OptionsValidationException>()).Which.Message.Should().Contain(key);
    }

    private IHost Worker(bool executeJobs, Dictionary<string, string?> settings)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            EnvironmentName = Environments.Development,
        });
        settings["ConnectionStrings:Database"] = database.ConnectionString;
        builder.Configuration.AddInMemoryCollection(settings);
        WorkerConfiguration.Configure(builder, executeJobs);
        return builder.Build();
    }

    private async Task SeedAsync(string worker, string silentFor)
    {
        await using var command = dataSource.CreateCommand(
            "INSERT INTO foundation.worker_heartbeats (worker_id, last_seen_at_utc) "
            + "VALUES ($1, clock_timestamp() - $2::interval)");
        command.Parameters.AddWithValue(worker);
        command.Parameters.AddWithValue(silentFor);
        await command.ExecuteNonQueryAsync();
    }

    private async Task<IReadOnlyList<string>> WorkersAsync()
    {
        await using var command = dataSource.CreateCommand(
            "SELECT worker_id FROM foundation.worker_heartbeats ORDER BY worker_id");
        await using var reader = await command.ExecuteReaderAsync();
        var workers = new List<string>();
        while (await reader.ReadAsync()) workers.Add(reader.GetString(0));
        return workers;
    }
}
