using System.Net;
using System.Text.Json;
using Serilog.Events;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoEvents.Tests.E2E;

/// <summary>WoD Events refusing this service's access answers 502, never the 401 an ended session answers.</summary>
public sealed class EventsAccessRefusedTests
{
    private const int AccessRefusedEventId = 1001;

    private static readonly string Organization = $"/api/organizations/{EventsTestIdentity.Organization}";
    private static readonly string Base = $"{Organization}/events-api/api/events/v1";
    private static readonly string Digests = $"{Organization}/delivery/api/events/v1/catalogs/ocharo-fashion/digests";
    private static readonly string Image =
        $"{Base}/catalogs/ocharo-fashion/events/22222222-2222-4222-8222-222222222222/images/0";

    [Theory]
    [InlineData(AppErrorType.Unauthorized)]
    [InlineData(AppErrorType.ExternalUnauthorized)]
    public async Task Routes_ShouldAnswer502AndLogTheOperation_WhenEventsRefusesTheServicesAccess(AppErrorType refusal)
    {
        var refused = AppError.Of(refusal, "events-internal-detail", null, "", "", 0);
        var logs = new CapturedLogs();
        await using var host = EventsHost.Create(
            new Dictionary<string, string?>(),
            new RecordingEventsBrokers { Failure = refused },
            logs: logs,
            digests: new FakeDigestsBroker { Failure = refused });
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        var routes = new (string Path, string Operation)[]
        {
            ($"{Base}/catalogs/ocharo-fashion/tracking", "ListTrackingQuery"),
            ($"{Base}/workflow", "GetWorkflowQuery"),
            (Digests, "ListDigestsQuery"),
            (Image, "GetEventQuery"),
        };

        foreach (var (path, operation) in routes)
        {
            var seen = logs.WithEventId(AccessRefusedEventId).Count;

            using var response = await owner.GetAsync(path);

            response.StatusCode.Should().Be(HttpStatusCode.BadGateway, path);
            var body = await response.Content.ReadAsStringAsync();
            body.Should().NotContain("events-internal-detail");
            using var problem = JsonDocument.Parse(body);
            problem.RootElement.GetProperty("code").GetString().Should().Be(nameof(AppErrorType.ExternalRejected));
            var entry = logs.WithEventId(AccessRefusedEventId).Skip(seen).Should().ContainSingle().Which;
            entry.Level.Should().Be(LogEventLevel.Warning);
            entry.Properties["Operation"].Should().BeOfType<ScalarValue>().Which.Value.Should().Be(operation);
        }
    }

    [Fact]
    public async Task Routes_ShouldStillPassOnAForbidden_WithoutTheAccessWarning()
    {
        var logs = new CapturedLogs();
        var events = new RecordingEventsBrokers { Failure = AppErrorFactory.Forbidden("Not the owner organization.") };
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), events, logs: logs);
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.GetAsync($"{Base}/catalogs/ocharo-fashion/freshness");

        response.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        logs.WithEventId(AccessRefusedEventId).Should().BeEmpty();
    }
}
