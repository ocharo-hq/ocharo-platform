using System.Net;
using System.Reflection;
using AwesomeAssertions;
using BrandWorkspace.Api;
using BrandWorkspace.Api.Configurations;
using BrandWorkspace.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Serilog.Events;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Foundation.Configuration.ConfigCheck;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Testing;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Desk checks its settings as it starts, and logs what its startup and backfill meet by event.</summary>
public sealed class HostSettingsTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Theory]
    [InlineData("Files:BaseUrl", "files.example.test", null, null)]
    [InlineData("Files:BackfillTimeout", "00:00:00", null, null)]
    [InlineData("ImageProcessing:WorkerBaseUrl", "http://worker.example.test:8080", null, null)]
    [InlineData("ImageProcessing:WorkerKey", "short", "ImageProcessing:WorkerBaseUrl", "http://image-worker:8080")]
    [InlineData("Worker:HeartbeatStaleAfter", "00:00:00", null, null)]
    public async Task Startup_ShouldRefuseAnInvalidSetting_ByItsName(
        string key,
        string value,
        string? otherKey,
        string? otherValue)
    {
        var settings = new Dictionary<string, string?> { [key] = value };
        if (otherKey is not null) settings[otherKey] = otherValue;
        await using var factory = ConfiguredDeskHost.Create(fixture.ConnectionString, settings);

        var start = () => factory.CreateClient();

        start.Should().Throw<Exception>().Where(failure => failure.ToString().Contains(key));
    }

    [Fact]
    public async Task ConfigCheck_ShouldPass_OverTheSettingsADeploySupplies()
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = DeskTestHost.ApplicationName,
            EnvironmentName = Environments.Development,
        });
        var keys = Directory.CreateTempSubdirectory("brand-workspace-config-keys-");
        try
        {
            builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>(
                DeskTestHost.IdentityClientSettings)
            {
                ["ConnectionStrings:Database"] = fixture.ConnectionString,
                ["DEPLOY_ENVIRONMENT"] = "dev",
                ["DataProtection:KeysPath"] = keys.FullName,
                ["DataProtection:ApplicationName"] = "brand-workspace:config-check",
                ["Files:BaseUrl"] = TestFiles.Url,
                ["ImageProcessing:WorkerBaseUrl"] = "http://ocharo-dev-image-worker:8080",
                ["ImageProcessing:WorkerKey"] = new string('k', 32),
            });
            builder.Configure();
            await using var app = builder.Build();
            using var output = new StringWriter();
            using var error = new StringWriter();

            var exit = await ConfigCheckCommand.RunAsync(
                app.Services,
                "brand-workspace",
                [ConfigCheckCommand.Name, ConfigCheckCommand.CheckVerb],
                output,
                error);

            exit.Should().Be(0, error.ToString());
        }
        finally { keys.Delete(true); }
    }

    [Fact]
    public async Task Startup_ShouldNameEachRuntimeConfigAddressItLeavesOut()
    {
        var events = new CapturedEvents();
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["OcharoApps:Studio"] = "not an address" },
            events: events);

        using var client = factory.CreateClient();

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        var warning = events.Of(8300).Should().ContainSingle().Which;
        warning.Level.Should().Be(LogEventLevel.Warning);
        CapturedEvents.Property(warning, "SettingKeys").Should().Contain("Studio");
    }

    [Fact]
    public async Task Backfill_ShouldLogWhatItFilled_AndWhatStillReadsPostgreSql()
    {
        await SeedRowWaitingForItsFileAsync();
        var events = new CapturedEvents();
        var files = new TestFiles();
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["Files:BaseUrl"] = TestFiles.Url },
            files.Register,
            events);

        using var client = factory.CreateClient();

        var filled = await LoggedAsync(events, 8321);
        filled.Level.Should().Be(LogEventLevel.Information);
        CapturedEvents.Property(filled, "UpdatedCount").Should().Be("0");
        int.Parse(CapturedEvents.Property(filled, "WaitingCount")).Should().BePositive();
    }

    [Fact]
    public async Task Backfill_ShouldLogTheAnswerThatStoppedItsListing()
    {
        await SeedRowWaitingForItsFileAsync();
        var events = new CapturedEvents();
        var store = DispatchProxy.Create<IFileStoreBroker, ListingFiles>();
        ((ListingFiles)(object)store).Listing = _ =>
            Task.FromResult(Result<FilePage>.Fail(AppErrorFactory.NotFound("No such tenant.")));
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["Files:BaseUrl"] = TestFiles.Url },
            services =>
            {
                new TestFiles().Register(services);
                services.AddSingleton(store);
            },
            events);

        using var client = factory.CreateClient();

        var failed = await LoggedAsync(events, 8320);
        failed.Level.Should().Be(LogEventLevel.Warning);
        CapturedEvents.Property(failed, "ErrorType").Should().Be("NotFound");
    }

    [Fact]
    public void LogEvents_ShouldCarryIdsOfTheirOwn()
    {
        var ids = new[] { typeof(ApiAssemblyMarker).Assembly, typeof(InfrastructureAssembly).Assembly }
            .SelectMany(assembly => assembly.GetTypes())
            .SelectMany(type => type.GetMethods(
                BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic
                | BindingFlags.DeclaredOnly))
            .Select(method => method.GetCustomAttribute<LoggerMessageAttribute>())
            .OfType<LoggerMessageAttribute>()
            .Select(attribute => attribute.EventId)
            .ToList();

        ids.Should().Contain([8300, 8301, 8320, 8321, 8322, 8340, 8360]).And.OnlyHaveUniqueItems().And.NotContain(-1);
    }

    private static async Task<LogEvent> LoggedAsync(CapturedEvents events, int eventId)
    {
        var found = await PollingExtensions.UntilAsync(
            () => Task.FromResult(events.Of(eventId)),
            logged => logged.Count > 0,
            timeout: TimeSpan.FromSeconds(10));
        return found.Should().ContainSingle().Which;
    }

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
}
