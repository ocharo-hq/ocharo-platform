using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.WebUtilities;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoEvents.Tests.E2E.Wire;

/// <summary>What the mirror sends WoD Events through the real client: method, path, query, body and token.</summary>
public sealed class EventsWireRequestTests
{
    private const string Catalog = "api/events/v1/catalogs/ocharo-fashion";
    private const string EventId = "22222222-2222-4222-8222-222222222222";
    private const string DigestId = "33333333-3333-4333-8333-333333333333";

    private static readonly string Organization = $"/api/organizations/{EventsTestIdentity.Organization}";
    private static readonly string Mirror = $"{Organization}/events-api/";
    private static readonly string Delivery = $"{Organization}/delivery/";

    /// <summary>Every filter of the tracking list, as the page sends it and as Events must receive it.</summary>
    private static readonly (string Name, string Value)[] Filters =
    [
        ("trackedOnly", "true"), ("stage", "applying"), ("stages", "shortlisted"), ("stages", "confirmed"),
        ("excludeStages", "skipped"), ("priority", "high"), ("from", "2026-11-19"), ("to", "2026-12-31"), (
            "kind", "trade-fair"),
        ("kinds", "runway"), ("city", "Tashkent"), ("cities", "samarkand"), ("status", "movedOnline"), (
            "sources", "afisha"),
        ("sources", "@ocharo:instagram"), ("publishedSince", "2026-11-12T00:00:00Z"), ("country", "UZ"), (
            "countries", "KZ"),
        ("excludeCountries", "RU"), ("includeUnknownCountry", "true"), ("text", "silk & ikat"), (
            "deadlineBefore", "2026-12-01"),
        ("includeUndated", "false"),
    ];

    [Fact]
    public async Task TrackingCalls_ShouldReachEventsRoutes_WithEveryFilterAndBody()
    {
        var stub = new StubEventsUpstream();
        await using var host = stub.CreateHost();
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        (string, string)[] page = [.. Filters, ("sort", "added"), ("cursor", "page-2"), ("limit", "25")];
        const string Spec = """
            {"stage":"attended","priority":"high","notes":"Bring the lookbook.",
             "fields":{"cost":"300 USD"},"references":[],
             "expectedRevision":3}
            """;

        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/tracking", page);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/tracking/facets", Filters);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/tracking/summary",
            [("today", "2026-11-19"), ("deadlineKinds", "application")]);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/tracking/{EventId}", []);
        var put = await SendsAsync(stub, owner, HttpMethod.Put, Mirror, $"{Catalog}/tracking/{EventId}", [], Spec);
        await SendsAsync(
            stub, owner, HttpMethod.Delete, Mirror, $"{Catalog}/tracking/{EventId}", [("expectedRevision", "4")]);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/tracking/{EventId}/history", []);

        ShouldCarry<TrackingSpec>(put, Spec);
        JsonNode.Parse(put.Body!)!["priority"]!.GetValue<string>().Should().Be("high");
        JsonNode.Parse(put.Body!)!["expectedRevision"]!.GetValue<int>().Should().Be(3);
    }

    [Fact]
    public async Task EventWorkflowCalendarAndFreshnessCalls_ShouldReachEventsRoutes()
    {
        var stub = new StubEventsUpstream();
        await using var host = stub.CreateHost();
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        const string Proposal = """
            {"facts":{"title":{"und":"Ikat Days"},"kind":"festival","place":{"country":"UZ"}}}
            """;
        const string Workflow = """
            {"stages":[{"key":"candidate","label":{"en":"Candidate"},"class":"open"}],"defaultStage":"candidate",
             "expectedRevision":3}
            """;

        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/events/{EventId}", []);
        var proposed = await SendsAsync(stub, owner, HttpMethod.Post, Mirror, $"{Catalog}/candidates", [], Proposal);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, "api/events/v1/workflow", []);
        var written = await SendsAsync(stub, owner, HttpMethod.Put, Mirror, "api/events/v1/workflow", [], Workflow);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/events.ics",
            [("from", "2026-11-19"), ("kind", "runway"), ("review", "published")]);
        await SendsAsync(stub, owner, HttpMethod.Get, Mirror, $"{Catalog}/freshness", []);

        ShouldCarry<EventSpec>(proposed, Proposal);
        ShouldCarry<WorkflowSpec>(written, Workflow);
    }

    [Fact]
    public async Task DigestCalls_ShouldReachEventsRoutes()
    {
        var stub = new StubEventsUpstream();
        await using var host = stub.CreateHost();
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        const string Digests = $"{Catalog}/digests";

        await SendsAsync(stub, owner, HttpMethod.Get, Delivery, Digests, []);
        await SendsAsync(stub, owner, HttpMethod.Get, Delivery, $"{Digests}/{DigestId}", []);
        var created = await SendsAsync(stub, owner, HttpMethod.Post, Delivery, Digests, [], WireAnswers.DigestJson);
        var updated = await SendsAsync(
            stub, owner, HttpMethod.Put, Delivery, $"{Digests}/{DigestId}", [], WireAnswers.DigestJson);
        await SendsAsync(
            stub, owner, HttpMethod.Delete, Delivery, $"{Digests}/{DigestId}", [("expectedRevision", "2")]);
        await SendsAsync(stub, owner, HttpMethod.Post, Delivery, $"{Digests}/{DigestId}/preview", []);
        await SendsAsync(stub, owner, HttpMethod.Post, Delivery, $"{Digests}/{DigestId}/send", []);
        await SendsAsync(
            stub, owner, HttpMethod.Get, Delivery, $"{Digests}/{DigestId}/runs", [("cursor", "c1"), ("limit", "5")]);

        ShouldCarry<DigestSpec>(created, WireAnswers.DigestJson);
        ShouldCarry<DigestSpec>(updated, WireAnswers.DigestJson);
    }

    [Fact]
    public async Task Calls_ShouldExchangeThePersonsToken_OncePerPerson()
    {
        var stub = new StubEventsUpstream();
        await using var host = stub.CreateHost();
        using var owner = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Owner);
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);

        (await owner.GetAsync($"{Mirror}api/events/v1/workflow")).EnsureSuccessStatusCode();
        (await owner.GetAsync($"{Mirror}api/events/v1/workflow")).EnsureSuccessStatusCode();
        (await viewer.GetAsync($"{Mirror}api/events/v1/workflow")).EnsureSuccessStatusCode();

        stub.TokenForms.Select(form => form["subject_token"]).Should()
            .Equal("subject-token-owner-sub", "subject-token-viewer-sub");
        var form = stub.TokenForms.First();
        form["grant_type"].Should().Be("urn:ietf:params:oauth:grant-type:token-exchange");
        form["subject_token_type"].Should().Be("urn:ietf:params:oauth:token-type:access_token");
        form["resource"].Should().Be(EventsHost.EventsUrl);
        form["client_id"].Should().Be("ocharo-events");
        stub.Requests.Should().HaveCount(3).And.OnlyContain(
            request => request.Authorization == $"Bearer {StubEventsUpstream.AccessToken}");
    }

    /// <summary>Calls a mirrored route and checks the one request Events received for it.</summary>
    /// <param name="stub">The stubbed Events.</param>
    /// <param name="client">The signed-in client.</param>
    /// <param name="method">The method on both sides.</param>
    /// <param name="prefix">The mirror's prefix.</param>
    /// <param name="path">Events' route.</param>
    /// <param name="query">The query on both sides.</param>
    /// <param name="body">The page's body.</param>
    /// <returns>The request Events received.</returns>
    private static async Task<SentRequest> SendsAsync(
        StubEventsUpstream stub, HttpClient client, HttpMethod method, string prefix, string path,
        (string Name, string Value)[] query, string? body = null)
    {
        var seen = stub.Requests.Count;
        var address = prefix + path;
        foreach (var (name, value) in query)
            address = QueryHelpers.AddQueryString(address, name, value);
        using var request = new HttpRequestMessage(method, address);
        if (body is not null) request.Content = new StringContent(body, Encoding.UTF8, "application/json");

        using var response = await client.SendAsync(request);

        response.IsSuccessStatusCode.Should().BeTrue("{0} {1} answered {2}", method, path, response.StatusCode);
        var sent = stub.Requests.Skip(seen).Should().ContainSingle().Which;
        sent.Method.Should().Be(method);
        sent.Uri.GetLeftPart(UriPartial.Path).Should().Be(EventsHost.EventsUrl + path);
        sent.Authorization.Should().Be($"Bearer {StubEventsUpstream.AccessToken}");
        QueryHelpers.ParseQuery(sent.Uri.Query)
            .SelectMany(pair => pair.Value.Select(value => (pair.Key, value!)))
            .Should().BeEquivalentTo(WithDefaults(method, path, query), "{0} {1}", method, path);
        if (body is null) sent.Body.Should().BeNull();
        return sent;
    }

    /// <summary>The list always names its page size, the default one when the page named none.</summary>
    /// <param name="method">The method.</param>
    /// <param name="path">Events' route.</param>
    /// <param name="query">The page's query.</param>
    /// <returns>The query Events must receive.</returns>
    private static (string, string)[] WithDefaults(
        HttpMethod method, string path, (string Name, string Value)[] query) =>
        method == HttpMethod.Get && path.EndsWith("/tracking", StringComparison.Ordinal)
            && query.All(pair => pair.Name != "limit")
            ? [.. query, ("limit", "50")]
            : query;

    /// <summary>The body Events received reads back as what the page sent, in Events' own model.</summary>
    /// <param name="sent">The request Events received.</param>
    /// <param name="page">The page's body.</param>
    private static void ShouldCarry<T>(SentRequest sent, string page)
    {
        var expected = JsonSerializer.SerializeToNode(
            JsonSerializer.Deserialize<T>(page, JsonOptionsConstants.Default), JsonOptionsConstants.Default);

        JsonNode.DeepEquals(JsonNode.Parse(sent.Body!), expected).Should().BeTrue(sent.Body);
    }
}
