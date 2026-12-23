using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using WoD.Sdk.Beta.Be.Events.Client;

namespace OcharoEvents.Tests.E2E;

/// <summary>The settings rules a boot checks: addresses, catalog, link timeout and key names.</summary>
public sealed class SettingsStartupTests
{
    private const string FilesUrl = "https://files.example.test/";
    private const string Key = "test-read-only-key";

    [Theory]
    [InlineData("Events:BaseUrl", "events.example.test")]
    [InlineData("Events:BaseUrl", "http://events.example.test/")]
    [InlineData("Events:Catalog", " ")]
    [InlineData("Files:LinkTimeout", "-00:00:05")]
    [InlineData("Files:LinkTimeout", "00:00:00")]
    [InlineData("Files:LinkTimeout", "00:00:31")]
    public async Task DeployedHost_ShouldRefuseToBoot_AndNameTheSetting_WhenAValueBreaksItsRule(
        string key, string value)
    {
        var log = await RefusedBootAsync(new Dictionary<string, string?> { [key] = value });

        log.Should().Contain(key);
    }

    [Theory]
    [InlineData(FilesUrl, null, "Files:ApiKey is required")]
    [InlineData(null, Key, "Files:BaseUrl is required")]
    [InlineData("files.example.test", Key, "Files:BaseUrl must be an absolute https URL")]
    [InlineData("http://files.example.test/", Key, "Files:BaseUrl must be an absolute https URL")]
    public async Task DeployedHost_ShouldRefuseToBoot_WhenTheFilesPairIsHalfSetOrNotAServiceUrl(
        string? baseUrl, string? apiKey, string expected)
    {
        var log = await RefusedBootAsync(
            new Dictionary<string, string?> { ["Files:BaseUrl"] = baseUrl, ["Files:ApiKey"] = apiKey });

        log.Should().Contain(expected).And.NotContain(Key);
    }

    [Theory]
    [InlineData("Events:BaseURI")]
    [InlineData("Files:ApiKeys")]
    [InlineData("OcharoApps:Desks")]
    public async Task DeployedHost_ShouldRefuseToBoot_WhenADeclaredSectionHasAnUnknownKey(string key)
    {
        var log = await RefusedBootAsync(new Dictionary<string, string?> { [key] = "https://example.test/" });

        log.Should().Contain(key);
    }

    [Fact]
    public async Task DeployedHost_ShouldBoot_WithEveryKeyItsDeploymentSets()
    {
        var settings = new Dictionary<string, string?>
        {
            ["DEPLOY_ENVIRONMENT"] = "prod",
            ["Events:BaseUrl"] = EventsHost.EventsUrl,
            ["Events:Catalog"] = "ocharo-fashion",
            ["Files:BaseUrl"] = FilesUrl,
            ["Files:ApiKey"] = Key,
            ["Files:LinkTimeout"] = "00:00:30",
        };
        foreach (var app in new[] { "Desk", "Catalogue", "Studio", "Marketing", "Editorial", "Brand", "Atlas", "Wear",
            "Blog", "Events" })
            settings[$"OcharoApps:{app}"] = "https://app.example.test/";
        await using var host = EventsHost.Create(settings);
        using var client = EventsTestIdentity.Anonymous(host.Factory);

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LocalRun_ShouldAcceptPlainHttp()
    {
        await using var host = EventsHost.Create(
            new Dictionary<string, string?>
            {
                ["Events:BaseUrl"] = "http://localhost:5000/",
                ["Files:BaseUrl"] = "http://localhost:5001/",
                ["Files:ApiKey"] = Key,
            },
            environment: "Development");
        using var client = EventsTestIdentity.Anonymous(host.Factory);

        (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
        host.Factory.Services.GetRequiredService<IOptions<EventsClientOptions>>().Value.BaseAddress
            .Should().Be(new Uri("http://localhost:5000/"));
    }

    private static async Task<string> RefusedBootAsync(Dictionary<string, string?> settings)
    {
        var logs = new CapturedLogs();
        settings["DEPLOY_ENVIRONMENT"] = "prod";
        await using var host = EventsHost.Create(settings, logs: logs);

        var failure = Record.Exception(() => EventsTestIdentity.Anonymous(host.Factory));

        failure.Should().NotBeNull();
        var log = string.Join("\n", logs.Entries.Select(entry => entry.Message));
        log.Should().Contain("The deployed boot refuses to serve");
        return log;
    }
}
