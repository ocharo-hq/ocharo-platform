using System.Net;
using System.Text;
using System.Text.Json;

namespace OcharoEvents.Tests.E2E;

/// <summary>The stored set's revision: a save made over an older one is refused with the current set.</summary>
public sealed class EventsFiltersRevisionTests
{
    private static readonly string OwnPath = $"/api/organizations/{EventsTestIdentity.Organization}/me/events-filters";

    [Fact]
    public async Task Get_ShouldAnswerRevisionZero_WhenNothingIsSaved()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.GetAsync(OwnPath);

        (await response.Content.ReadAsStringAsync()).Should().Be("""{"data":null,"revision":0}""");
    }

    [Fact]
    public async Task Put_ShouldCountEverySave_AndAnswerTheRevisionTheReadThenReturns()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var first = await PutAsync(owner, "Tashkent", 0);
        using var second = await PutAsync(owner, "Bukhara", 1);
        using var third = await PutAsync(owner, "Nukus", null);
        using var read = await owner.GetAsync(OwnPath);

        (await RevisionAsync(first)).Should().Be(1);
        (await RevisionAsync(second)).Should().Be(2);
        (await RevisionAsync(third)).Should().Be(3);
        (await RevisionAsync(read)).Should().Be(3);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(0)]
    [InlineData(9)]
    public async Task Put_ShouldAnswer409WithTheCurrentSet_WhenTheRevisionIsStale(long expected)
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        await PutAsync(owner, "Tashkent", 0);
        await PutAsync(owner, "Bukhara", 1);

        using var stale = await PutAsync(owner, "Nukus", expected);

        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        stale.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        var problem = await BodyAsync(stale);
        problem.GetProperty("revision").GetInt64().Should().Be(2);
        Cities(problem.GetProperty("data")).Should().Equal("Bukhara");
        var kept = await BodyAsync(await owner.GetAsync(OwnPath));
        Cities(kept.GetProperty("data")).Should().Equal("Bukhara");
        kept.GetProperty("revision").GetInt64().Should().Be(2);
    }

    [Fact]
    public async Task Put_ShouldAnswer409WithNoSet_WhenARevisionIsExpectedAndNothingIsSaved()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var stale = await PutAsync(owner, "Nukus", 3);

        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        var problem = await BodyAsync(stale);
        problem.GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
        problem.GetProperty("revision").GetInt64().Should().Be(0);
        (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Put_ShouldRefuseTheSaveThatArrivesLate_AfterASaveWithoutARevision()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        await PutAsync(owner, "Tashkent", 0);

        // A tab being left sends its newest set with no revision; the older save it replaces arrives after it.
        using var leaving = await PutAsync(owner, "Bukhara", null);
        using var late = await PutAsync(owner, "Nukus", 1);

        leaving.StatusCode.Should().Be(HttpStatusCode.OK);
        late.StatusCode.Should().Be(HttpStatusCode.Conflict);
        Cities((await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data")).Should().Equal("Bukhara");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public async Task Put_ShouldLetOnlyOneOfManySavesOverOneRevisionThrough(long expected)
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        if (expected == 1)
            await PutAsync(owner, "Tashkent", 0);

        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(index => PutAsync(owner, $"city-{index}", expected)));

        answers.Count(answer => answer.StatusCode == HttpStatusCode.OK).Should().Be(1);
        answers.Count(answer => answer.StatusCode == HttpStatusCode.Conflict).Should().Be(7);
        (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("revision").GetInt64().Should().Be(expected + 1);
    }

    [Theory]
    [InlineData("-1")]
    [InlineData("1.5")]
    [InlineData("\"1\"")]
    [InlineData("null")]
    [InlineData("1, \"expectedRevision\": 1")]
    public async Task Put_ShouldAnswer400_ForARevisionThatIsNoWholeNumber(string value)
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.PutAsync(
            OwnPath, Json($$"""{ "filters": { "cities": ["Tashkent"] }, "expectedRevision": {{value}} }"""));

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await BodyAsync(response)).ToString().Should().Contain("expectedRevision:");
        (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
    }

    private static StringContent Json(string json) => new(json, Encoding.UTF8, "application/json");

    private static Task<HttpResponseMessage> PutAsync(HttpClient client, string city, long? expectedRevision)
    {
        var expected = expectedRevision is null ? "" : $", \"expectedRevision\": {expectedRevision}";
        return client.PutAsync(OwnPath, Json($$"""{ "filters": { "cities": ["{{city}}"] }{{expected}} }"""));
    }

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private static async Task<long> RevisionAsync(HttpResponseMessage response)
    {
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await BodyAsync(response)).GetProperty("revision").GetInt64();
    }

    private static string[] Cities(JsonElement saved) =>
        saved.GetProperty("filters").GetProperty("cities").EnumerateArray().Select(item => item.GetString()!).ToArray();
}
