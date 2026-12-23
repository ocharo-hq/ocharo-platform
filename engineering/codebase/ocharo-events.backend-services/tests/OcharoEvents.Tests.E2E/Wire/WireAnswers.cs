using System.Net;
using System.Text;
using System.Text.Json;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoEvents.Tests.E2E.Wire;

/// <summary>Answers each of WoD Events' routes the service calls with a model of that route's shape.</summary>
internal sealed class WireAnswers
{
    /// <summary>The digest the tests create, as the page's editor writes one.</summary>
    public const string DigestJson = """
        {"name":"Weekly","channel":"telegram",
         "schedule":{"days":["monday"],"times":["09:00"],"timeZone":"Asia/Tashkent"},
         "selection":{"newSinceLastRun":true},"recipients":[{"subject":"owner-sub"}],"language":"uz-Latn"}
        """;

    private static readonly Guid Id = Guid.Parse("22222222-2222-4222-8222-222222222222");

    public HttpResponseMessage For(SentRequest sent)
    {
        var path = sent.Uri.AbsolutePath;
        if (path.EndsWith("/events.ics", StringComparison.Ordinal))
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", Encoding.UTF8, "text/calendar"),
            };

        var segments = path.Split('/', StringSplitOptions.RemoveEmptyEntries).Skip(3).ToArray();
        var data = segments is ["workflow"] ? new RecordingEventsBrokers().Workflow : CatalogModel(
            sent.Method, segments[2..]);
        return StubEventsUpstream.Json(
            HttpStatusCode.OK, JsonSerializer.Serialize(new { data }, JsonOptionsConstants.Default));
    }

    private static object CatalogModel(HttpMethod method, string[] route) => route switch
    {
        ["tracking"] => new TrackingPage([], null),
        ["tracking", "facets"] => new TrackingFacetsModel
        {
            Total = 0, Countries = [], Cities = [], Kinds = [], Stages = [], Priorities = [], Sources = [],
            OpenDeadline = new TrackingDeadlineFacet(new DateOnly(2026, 11, 19), 0),
        },
        ["tracking", "summary"] => new TrackingSummaryModel
        {
            ByStage = new Dictionary<string, int>(), Untracked = 0, UpcomingDeadlines = [],
        },
        ["tracking", _] when method == HttpMethod.Get => new TrackedEventModel { Event = RecordingEventsBrokers.Event(
            Id, "Week") },
        ["tracking", _] => RecordingEventsBrokers.Tracking(Id, "shortlisted"),
        ["tracking", _, "history"] =>
            new[] { new TrackingHistoryEntryModel { ToStage = "shortlisted", AtUtc = RecordingEventsBrokers.At } },
        ["events", _] or ["candidates"] => RecordingEventsBrokers.Event(Id, "Week"),
        ["freshness"] => new IntakeFreshnessModel { FailingSources = 0 },
        ["digests", ..] => DigestModelFor(method, route),
        _ => throw new InvalidOperationException($"No answer for {method} {string.Join('/', route)}."),
    };

    private static object DigestModelFor(HttpMethod method, string[] route)
    {
        var digests = new FakeDigestsBroker();
        var spec = JsonSerializer.Deserialize<DigestSpec>(DigestJson, JsonOptionsConstants.Default)!;
        var digest = digests.CreateAsync("ocharo-fashion", spec).Result.ValueOrThrow();
        return route switch
        {
            ["digests"] when method == HttpMethod.Get => new[] { digest },
            ["digests", _, "preview"] => digests.PreviewAsync("ocharo-fashion", digest.Id).Result.ValueOrThrow(),
            ["digests", _, "send"] => digests.SendNowAsync("ocharo-fashion", digest.Id).Result.ValueOrThrow(),
            ["digests", _, "runs"] => new DigestRunPage([], null),
            _ => digest,
        };
    }
}
