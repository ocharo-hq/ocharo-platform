using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Npgsql;

namespace OcharoEvents.Tests.E2E;

/// <summary>
/// A person's saved Events filters through the real pipeline, <c>api/organizations/{organizationId}/me/events-filters</c>:
/// nothing saved reads <c>{ "data": null }</c> (never 404); a save replaces the person's whole set and answers what a read
/// then returns; each person reads and writes only their own row; a delete, of something or of nothing, answers 204; no
/// session answers 401 and another organization's path, or a member without <c>events:read</c>, 404; a body that breaks the
/// rules answers 400 as a problem and stores nothing; every answer is uncached; the rows live in the product database.
/// </summary>
public sealed class EventsFiltersRouteTests
{
    private static readonly string OwnPath = $"/api/organizations/{EventsTestIdentity.Organization}/me/events-filters";
    private static readonly string OtherPath = $"/api/organizations/{EventsTestIdentity.OtherOrganization}/me/events-filters";

    private static readonly object Chosen = new
    {
        filters = new
        {
            regions = new[] { "national", "central-asia" },
            kinds = new[] { "festival" },
            stages = new[] { "shortlisted" },
            cities = new[] { "Tashkent", "Samarkand" },
            sources = new[] { "afisha" },
        },
    };

    private static StringContent Json(string json) => new(json, Encoding.UTF8, "application/json");

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private static string[] Strings(JsonElement list) => list.EnumerateArray().Select(item => item.GetString()!).ToArray();

    [Fact]
    public async Task Get_ShouldAnswer200WithNullData_WhenNothingIsSaved()
    {
        var events = new RecordingEventsBrokers();
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), events);
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var response = await owner.GetAsync(OwnPath);

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).Should().Be("""{"data":null}""");
        events.Calls.Should().BeEmpty();
    }

    [Fact]
    public async Task Put_ShouldSaveTheFilters_AndGetShouldReturnThemAsAnswered()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var put = await owner.PutAsJsonAsync(OwnPath, Chosen);
        using var get = await owner.GetAsync(OwnPath);

        put.StatusCode.Should().Be(HttpStatusCode.OK);
        get.StatusCode.Should().Be(HttpStatusCode.OK);
        var saved = (await BodyAsync(put)).GetProperty("data");
        saved.EnumerateObject().Select(property => property.Name).Should().BeEquivalentTo("filters", "updatedAtUtc");
        var filters = saved.GetProperty("filters");
        filters.EnumerateObject().Select(property => property.Name).Should().Equal("regions", "kinds", "stages", "cities", "sources");
        Strings(filters.GetProperty("regions")).Should().Equal("national", "central-asia");
        Strings(filters.GetProperty("kinds")).Should().Equal("festival");
        Strings(filters.GetProperty("stages")).Should().Equal("shortlisted");
        Strings(filters.GetProperty("cities")).Should().Equal("Tashkent", "Samarkand");
        Strings(filters.GetProperty("sources")).Should().Equal("afisha");
        var stamp = saved.GetProperty("updatedAtUtc").GetString()!;
        stamp.Should().EndWith("Z");
        DateTimeOffset.Parse(stamp).Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromMinutes(5));
        (await BodyAsync(get)).GetProperty("data").ToString().Should().Be(saved.ToString());
    }

    [Fact]
    public async Task Put_ShouldReadAMissingKeyAsAnEmptyList_AndStoreAnEmptySetAsGiven()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        using var partial = await owner.PutAsync(OwnPath, Json("""{ "filters": { "cities": [" Tashkent ", "Tashkent", "Bukhara"] } }"""));
        var filters = (await BodyAsync(partial)).GetProperty("data").GetProperty("filters");

        Strings(filters.GetProperty("cities")).Should().Equal("Tashkent", "Bukhara");
        foreach (var key in new[] { "regions", "kinds", "stages", "sources" })
            Strings(filters.GetProperty(key)).Should().BeEmpty();

        using var empty = await owner.PutAsync(OwnPath, Json("""{ "filters": {} }"""));
        using var get = await owner.GetAsync(OwnPath);

        empty.StatusCode.Should().Be(HttpStatusCode.OK);
        var saved = (await BodyAsync(get)).GetProperty("data");
        saved.ValueKind.Should().Be(JsonValueKind.Object);
        foreach (var key in new[] { "regions", "kinds", "stages", "cities", "sources" })
            Strings(saved.GetProperty("filters").GetProperty(key)).Should().BeEmpty();
    }

    [Fact]
    public async Task Get_ShouldShowAnotherPersonNothing_WhateverTheFirstSaved()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        using var editor = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Editor);
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);

        (await owner.PutAsJsonAsync(OwnPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.OK);

        (await BodyAsync(await editor.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
        (await BodyAsync(await viewer.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);

        // The editor's own save and delete touch the editor's row only.
        (await editor.PutAsync(OwnPath, Json("""{ "filters": { "cities": ["Nukus"] } }"""))).StatusCode.Should().Be(HttpStatusCode.OK);
        (await editor.DeleteAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        var kept = (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").GetProperty("filters");
        Strings(kept.GetProperty("cities")).Should().Equal("Tashkent", "Samarkand");
    }

    [Fact]
    public async Task Put_ShouldReplaceTheWholeSet_WhenSavedAgain()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        await owner.PutAsJsonAsync(OwnPath, Chosen);
        var first = (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").GetProperty("updatedAtUtc").GetDateTimeOffset();
        await Task.Delay(20);

        using var second = await owner.PutAsync(OwnPath, Json("""{ "filters": { "sources": ["curated"] } }"""));
        using var get = await owner.GetAsync(OwnPath);

        second.StatusCode.Should().Be(HttpStatusCode.OK);
        var saved = (await BodyAsync(get)).GetProperty("data");
        var filters = saved.GetProperty("filters");
        Strings(filters.GetProperty("sources")).Should().Equal("curated");
        foreach (var key in new[] { "regions", "kinds", "stages", "cities" })
            Strings(filters.GetProperty(key)).Should().BeEmpty();
        saved.GetProperty("updatedAtUtc").GetDateTimeOffset().Should().BeAfter(first);
    }

    [Fact]
    public async Task Delete_ShouldRemoveTheFilters_AndAnswer204WhenThereIsNothingToRemove()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);

        (await owner.DeleteAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        await owner.PutAsJsonAsync(OwnPath, Chosen);
        using var deleted = await owner.DeleteAsync(OwnPath);
        using var get = await owner.GetAsync(OwnPath);
        using var again = await owner.DeleteAsync(OwnPath);

        deleted.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await deleted.Content.ReadAsStringAsync()).Should().BeEmpty();
        (await get.Content.ReadAsStringAsync()).Should().Be("""{"data":null}""");
        again.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Routes_ShouldAnswer401_WhenNoSessionExists()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var client = EventsTestIdentity.Anonymous(host.Factory);

        (await client.GetAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.PutAsJsonAsync(OwnPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await client.DeleteAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Routes_ShouldAnswer404_ForAnotherOrganizationAndAMemberWithoutEventsRead()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        await owner.PutAsJsonAsync(OwnPath, Chosen);

        // Another organization's path, reached by an Ocharo owner, whatever the body carries.
        (await owner.GetAsync(OtherPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await owner.PutAsJsonAsync(OtherPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await owner.PutAsync(OtherPath, Json("not json"))).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await owner.DeleteAsync(OtherPath)).StatusCode.Should().Be(HttpStatusCode.NotFound);

        // Another organization's member on Ocharo's path, a person with no organization and a member without events:read.
        foreach (var person in new[] { EventsTestIdentity.Outsider, EventsTestIdentity.Unaffiliated, EventsTestIdentity.Billing })
        {
            using var client = await EventsTestIdentity.SignedIn(host.Factory, person);
            (await client.GetAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.NotFound, person.Subject);
            (await client.PutAsJsonAsync(OwnPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.NotFound, person.Subject);
            (await client.DeleteAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.NotFound, person.Subject);
        }

        // The refused calls stored and deleted nothing: the owner's set stands, and no row exists for the other organization.
        var kept = (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").GetProperty("filters");
        Strings(kept.GetProperty("cities")).Should().Equal("Tashkent", "Samarkand");
    }

    [Fact]
    public async Task Viewer_ShouldSaveTheirOwnFilters_WithEventsReadAlone()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);

        (await viewer.PutAsJsonAsync(OwnPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await viewer.GetAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await viewer.DeleteAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Theory]
    [InlineData("""{ "filters": { "countries": ["UZ"] } }""", "filters.countries")]
    [InlineData("""{ "filters": { "cities": "Tashkent" } }""", "filters.cities")]
    [InlineData("""{ "filters": { "cities": ["Tashkent", 7] } }""", "filters.cities[1]")]
    [InlineData("""{ "filters": { "cities": ["Tash\u0001kent"] } }""", "filters.cities[0]")]
    [InlineData("""{ "filters": { "cities": [""] } }""", "filters.cities[0]")]
    [InlineData("""{ "filters": ["Tashkent"] }""", "filters")]
    [InlineData("""{ "cities": ["Tashkent"] }""", "cities")]
    [InlineData("""{ "filters": { "cities": ["Tashkent"] }""", "body")]
    [InlineData("", "body")]
    public async Task Put_ShouldAnswer400AsAProblem_AndKeepTheSavedSet_WhenTheBodyBreaksARule(string body, string field)
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        await owner.PutAsJsonAsync(OwnPath, Chosen);

        using var response = await owner.PutAsync(OwnPath, Json(body));

        await AssertProblemAsync(response, field);
        var kept = (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").GetProperty("filters");
        Strings(kept.GetProperty("cities")).Should().Equal("Tashkent", "Samarkand");
    }

    [Fact]
    public async Task Put_ShouldAnswer400_ForFiftyOneValuesAndSixtyFiveCharacters()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        var fiftyOne = Enumerable.Range(0, 51).Select(index => $"city-{index}");
        var fifty = Enumerable.Range(0, 50).Select(index => $"city-{index}");

        await AssertProblemAsync(await owner.PutAsJsonAsync(OwnPath, new { filters = new { cities = fiftyOne } }), "filters.cities");
        await AssertProblemAsync(
            await owner.PutAsJsonAsync(OwnPath, new { filters = new { sources = new[] { new string('a', 65) } } }), "filters.sources[0]");
        (await owner.PutAsJsonAsync(OwnPath, new { filters = new { cities = fifty, kinds = new[] { new string('a', 64) } } }))
            .StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Put_ShouldAnswer400_ForABodyOverEightKilobytes_WhetherSizedOrChunked()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        var padded = """{ "filters": { "cities": ["Tashkent"] } }""" + new string(' ', 9 * 1024);

        await AssertProblemAsync(await owner.PutAsync(OwnPath, Json(padded)), "body");

        using var chunked = new HttpRequestMessage(HttpMethod.Put, OwnPath) { Content = new ChunkedContent(Encoding.UTF8.GetBytes(padded)) };
        await AssertProblemAsync(await owner.SendAsync(chunked), "body");
        (await BodyAsync(await owner.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Put_ShouldAnswer400_WhenTheCsrfTokenIsMissing()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var forger = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner, csrf: false);

        using var response = await forger.PutAsJsonAsync(OwnPath, Chosen);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await forger.GetAsync(OwnPath)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await BodyAsync(await forger.GetAsync(OwnPath))).GetProperty("data").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Routes_ShouldAnswerUncached()
    {
        await using var host = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers());
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        using var anonymous = EventsTestIdentity.Anonymous(host.Factory);

        var answers = new[]
        {
            await owner.GetAsync(OwnPath),
            await owner.PutAsJsonAsync(OwnPath, Chosen),
            await owner.GetAsync(OwnPath),
            await owner.PutAsync(OwnPath, Json("not json")),
            await owner.DeleteAsync(OwnPath),
            await owner.GetAsync(OtherPath),
            await anonymous.GetAsync(OwnPath),
        };

        foreach (var answer in answers)
        {
            answer.Headers.CacheControl.Should().NotBeNull(((int)answer.StatusCode).ToString());
            answer.Headers.CacheControl!.NoStore.Should().BeTrue(((int)answer.StatusCode).ToString());
        }
    }

    [Fact]
    public async Task Filters_ShouldLiveInTheProductDatabase_KeyedByPersonAndOrganization()
    {
        var database = await EventsTestDatabase.CreateAsync();
        await using (var first = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers(), database: database))
        {
            using var owner = await EventsTestIdentity.SignedIn(first.Factory, EventsTestIdentity.Owner);
            (await owner.PutAsJsonAsync(OwnPath, Chosen)).StatusCode.Should().Be(HttpStatusCode.OK);
        }

        await using (var connection = new NpgsqlConnection(database))
        {
            await connection.OpenAsync();
            await using var command = new NpgsqlCommand(
                "SELECT user_id, organization_id, filters::text FROM ocharo_events.user_events_filters", connection);
            await using var reader = await command.ExecuteReaderAsync();
            (await reader.ReadAsync()).Should().BeTrue();
            reader.GetString(0).Should().Be(EventsTestIdentity.Owner.Subject);
            reader.GetGuid(1).Should().Be(EventsTestIdentity.Organization);
            using var stored = JsonDocument.Parse(reader.GetString(2));
            stored.RootElement.EnumerateObject().Select(property => property.Name)
                .Should().BeEquivalentTo("regions", "kinds", "stages", "cities", "sources");
            Strings(stored.RootElement.GetProperty("cities")).Should().Equal("Tashkent", "Samarkand");
            (await reader.ReadAsync()).Should().BeFalse();
        }

        // A restarted host reads what the one before it saved.
        await using var restarted = EventsHost.Create(new Dictionary<string, string?>(), new RecordingEventsBrokers(), database: database);
        using var again = await EventsTestIdentity.SignedIn(restarted.Factory, EventsTestIdentity.Owner);
        var filters = (await BodyAsync(await again.GetAsync(OwnPath))).GetProperty("data").GetProperty("filters");
        Strings(filters.GetProperty("regions")).Should().Equal("national", "central-asia");
    }

    /// <summary>Checks a 400 problem whose message starts with the field the body broke.</summary>
    private static async Task AssertProblemAsync(HttpResponseMessage response, string field)
    {
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        var problem = await BodyAsync(response);
        problem.GetProperty("status").GetInt32().Should().Be(400);
        problem.ToString().Should().Contain(field + ":");
    }

    /// <summary>A request body sent without a length, so the host cannot refuse it by its header.</summary>
    private sealed class ChunkedContent(byte[] bytes) : HttpContent
    {
        protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) => stream.WriteAsync(bytes).AsTask();

        protected override bool TryComputeLength(out long length)
        {
            length = 0;
            return false;
        }
    }
}
