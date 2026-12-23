using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using AwesomeAssertions;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Serilog.Events;
using Testcontainers.PostgreSql;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Testing;
using WoD.Sdk.Beta.Be.Testing.Containers.Postgres;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>How Desk's API starts and answers around PostgreSQL and WoD Files.</summary>
public sealed class BootTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Startup_ShouldWaitForADatabaseThatStartsAfterTheHost()
    {
        var container = new PostgreSqlBuilder()
            .WithImage("postgres:18-alpine")
            .WithPortBinding(FreePort(), PostgreSqlBuilder.PostgreSqlPort)
            .Build();
        await using var database = new PostgresFixture(container);
        await database.StartAsync();
        var connection = database.ConnectionString;
        await container.StopAsync();
        var events = new CapturedEvents();
        await using var factory = ConfiguredDeskHost.Create(connection, events: events);
        var late = Task.Run(async () =>
        {
            await Task.Delay(TimeSpan.FromSeconds(3));
            await container.StartAsync();
        });

        using var client = await Task.Run(() => factory.CreateClient());
        await late;

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        var retried = events.Of(8301);
        retried.Should().NotBeEmpty("the first attempts found no database");
        retried[0].Level.Should().Be(LogEventLevel.Warning);
        CapturedEvents.Property(retried[0], "Attempt").Should().Be("1");
        CapturedEvents.Property(retried[0], "MaxAttempts").Should().Be("10");
    }

    [Fact]
    public async Task Startup_ShouldServeWhileWoDFilesHangs_AndCutTheBackfillAtItsBound()
    {
        await SeedRowWaitingForItsFileAsync();
        var asked = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var cut = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var hanging = Files(async token =>
        {
            asked.TrySetResult();
            try { await Task.Delay(Timeout.Infinite, token); }
            finally { cut.TrySetResult(); }
            throw new UnreachableException();
        });
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["Files:BaseUrl"] = TestFiles.Url, ["Files:BackfillTimeout"] = "00:01:00" },
            hanging);
        var boot = Stopwatch.StartNew();

        using var client = factory.CreateClient();
        await asked.Task.WaitAsync(TimeSpan.FromSeconds(10));

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        boot.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(30), "the API never waits for the backfill");
        cut.Task.IsCompleted.Should().BeFalse("the bound has not passed yet");
        factory.Clock.Advance(TimeSpan.FromMinutes(1));
        await cut.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task Startup_ShouldSurviveADatabaseFailureInsideTheBackfill()
    {
        await SeedRowWaitingForItsFileAsync();
        var events = new CapturedEvents();
        var failing = Files(_ => throw new NpgsqlException("The connection broke."));
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["Files:BaseUrl"] = TestFiles.Url },
            failing,
            events);

        using var client = factory.CreateClient();
        var stopped = await PollingExtensions.UntilAsync(
            () => Task.FromResult(events.Of(8322)),
            found => found.Count > 0,
            timeout: TimeSpan.FromSeconds(10));

        stopped.Should().ContainSingle().Which.Level.Should().Be(LogEventLevel.Warning);
        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task OrganizationRoutes_ShouldAnswer503_WhileTheDatabaseIsGone()
    {
        var container = new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build();
        await using var database = new PostgresFixture(container);
        await database.StartAsync();
        await using var factory = ConfiguredDeskHost.Create(database.ConnectionString);
        var organization = Guid.NewGuid();
        var member = Register(organization);
        using var client = DeskTestHost.CreateClient(factory, member);
        var brands = $"/api/organizations/{organization}/brands";
        (await client.GetAsync(brands)).StatusCode.Should().Be(HttpStatusCode.OK);

        await container.StopAsync();

        using var known = await client.GetAsync(brands);
        using var newcomer = DeskTestHost.CreateClient(factory, Register(organization));
        using var unknown = await newcomer.GetAsync(brands);
        known.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable, await known.Content.ReadAsStringAsync());
        unknown.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable, await unknown.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData(PostgresErrorCodes.AdminShutdown)]
    [InlineData(PostgresErrorCodes.CrashShutdown)]
    public void ServerShutdown_ShouldReadAsAnUnavailableDependency(string sqlState)
    {
        var mapper = fixture.Factory.Services.GetRequiredService<IExceptionMapper>();

        var error = mapper.Map(new PostgresException("terminating connection", "FATAL", "FATAL", sqlState));

        error.Type.Should().Be(AppErrorType.ExternalUnavailable);
    }

    [Theory]
    [InlineData("commerce.releases")]
    [InlineData("commerce.media")]
    [InlineData("sourcing.media")]
    [InlineData("preparation.media_files")]
    public async Task Health_ShouldNotBeReady_WhenATableTheRoutesReadIsMissing(string table)
    {
        await using var database = new PostgresFixture(new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build());
        await database.StartAsync();
        await using var factory = ConfiguredDeskHost.Create(database.ConnectionString);
        using var client = factory.CreateClient();
        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);

        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await using (var drop = dataSource.CreateCommand($"DROP TABLE {table} CASCADE"))
            await drop.ExecuteNonQueryAsync();

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
    }

    /// <summary>Stores a preparation image with Files off: its row has bytes and waits for a file id.</summary>
    private async Task SeedRowWaitingForItsFileAsync()
    {
        var owner = await fixture.CreateOwnerAsync();
        await fixture.Service.CreateMediaAsync(
            owner,
            "waiting.png",
            "Fixture",
            ConfiguredDeskHost.Png(),
            CancellationToken.None);
    }

    /// <summary>Puts an in-memory Files behind the host, its listing answered by <paramref name="listing"/>.</summary>
    private static Action<IServiceCollection> Files(Func<CancellationToken, Task<Result<FilePage>>> listing)
    {
        var store = DispatchProxy.Create<IFileStoreBroker, ListingFiles>();
        ((ListingFiles)(object)store).Listing = listing;
        return services =>
        {
            new TestFiles().Register(services);
            services.AddSingleton(store);
        };
    }

    private static string Register(Guid organization)
    {
        var subject = Guid.NewGuid().ToString("D");
        DeskTestHost.Register(new(subject, organization, "owner", "Outage fixture", $"{subject}@example.test"));
        return subject;
    }

    private static int FreePort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }
}

/// <summary>A Files store that answers only the listing the file id backfill pages through.</summary>
public class ListingFiles : DispatchProxy
{
    public Func<CancellationToken, Task<Result<FilePage>>> Listing { get; set; } = null!;

    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
        targetMethod?.Name == nameof(IFileStoreBroker.ListAsync)
            ? Listing((CancellationToken)args![^1]!)
            : throw new NotSupportedException(targetMethod?.Name);
}
