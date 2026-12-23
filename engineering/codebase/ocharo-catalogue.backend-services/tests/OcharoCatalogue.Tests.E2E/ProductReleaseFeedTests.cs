using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What the public feed answers before, between and after product releases.</summary>
public sealed class ProductReleaseFeedTests : IAsyncLifetime
{
    private const string Feed = "/api/public/catalogue?locale=en";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient client = null!;
    private HttpClient visitor = null!;
    private CatalogueEdits edits = null!;

    public Task InitializeAsync()
    {
        client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        edits = new CatalogueEdits(client);
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        visitor.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Feed_ShouldAnswerUnavailable_WhenNoProductWasReleasedYet()
    {
        await SeedAsync();

        var problem = await visitor.ProblemAsync(HttpStatusCode.ServiceUnavailable, HttpMethod.Get, Feed);
        using var head = await visitor.SendAsync(new HttpRequestMessage(HttpMethod.Head, Feed));

        problem.Text("reason").Should().Be("no_product_release");
        problem.TryGetProperty("products", out _).Should().BeFalse();
        head.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
    }

    [Fact]
    public async Task Feed_ShouldShowAnEdit_OnlyOnceItIsPublished()
    {
        await SeedAsync();
        await client.PublishProductsAsync();
        await edits.RenameAsync("en", "Silk vest");
        await edits.SaveSettingsAsync(settings => settings["priceNote"] = "Ask us");
        await edits.SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);

        var before = await FeedAsync();
        await client.PublishProductsAsync();
        var after = await FeedAsync();

        before.GetProperty("products")[0].Text("name").Should().Be("Vest");
        before.Text("priceNote").Should().NotBe("Ask us");
        before.GetProperty("collections").GetArrayLength().Should().Be(0);
        after.GetProperty("products")[0].Text("name").Should().Be("Silk vest");
        after.Text("priceNote").Should().Be("Ask us");
        after.GetProperty("collections")[0].GetProperty("productIds")[0].GetString().Should().Be(ReleaseSeeder.ProductId);
    }

    [Fact]
    public async Task Feed_ShouldAnswerNotModified_UntilTheNextPublish()
    {
        await SeedAsync();
        await client.PublishProductsAsync();
        using var first = await visitor.GetAsync(Feed);
        var tag = first.Headers.ETag!;

        await edits.PriceAsync(260_000);
        using var saved = await SendAsync(HttpMethod.Get, Feed, tag);
        using var head = await SendAsync(HttpMethod.Head, Feed, tag);
        await client.PublishProductsAsync();
        using var published = await SendAsync(HttpMethod.Get, Feed, tag);
        using var russian = await SendAsync(HttpMethod.Get, Feed.Replace("en", "ru", StringComparison.Ordinal), published.Headers.ETag!);

        first.Headers.CacheControl!.NoCache.Should().BeTrue();
        first.Headers.CacheControl.Public.Should().BeTrue();
        saved.StatusCode.Should().Be(HttpStatusCode.NotModified);
        saved.Headers.ETag.Should().Be(tag);
        head.StatusCode.Should().Be(HttpStatusCode.NotModified);
        published.StatusCode.Should().Be(HttpStatusCode.OK);
        published.Headers.ETag.Should().NotBe(tag);
        russian.StatusCode.Should().Be(HttpStatusCode.OK, "another language is another document");
    }

    [Fact]
    public async Task Feed_ShouldAnswerTheHeadersAlone_WhenAskedWithHead()
    {
        await SeedAsync();
        await client.PublishProductsAsync();

        using var whole = await visitor.GetAsync(Feed);
        using var head = await SendAsync(HttpMethod.Head, Feed, null);

        head.StatusCode.Should().Be(HttpStatusCode.OK);
        head.Headers.ETag.Should().Be(whole.Headers.ETag);
        head.Headers.GetValues("Access-Control-Allow-Origin").Single().Should().Be("*");
    }

    [Fact]
    public async Task Feed_ShouldTurnEmpty_WhenTheReleaseIsWithdrawnOnPurpose()
    {
        await SeedAsync();
        await edits.SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);
        var id = (await client.PublishProductsAsync()).GetProperty("id").GetGuid();
        using var live = await visitor.GetAsync(Feed);

        await client.DataAsync(HttpMethod.Post, $"/api/catalogue/releases/{id}/withdraw", new { reason = "Wrong prices" });
        using var withdrawn = await SendAsync(HttpMethod.Get, Feed, live.Headers.ETag!);
        var empty = JsonSerializer.Deserialize<JsonElement>(await withdrawn.Content.ReadAsStringAsync());
        await client.PublishProductsAsync();

        withdrawn.StatusCode.Should().Be(HttpStatusCode.OK);
        empty.GetProperty("products").GetArrayLength().Should().Be(0);
        empty.GetProperty("collections").GetArrayLength().Should().Be(0);
        empty.Text("brand").Should().Be("Ocharo");
        (await FeedAsync()).GetProperty("products").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Release_ShouldHoldNoPrivateFact_WhenTheProductHasSome()
    {
        await SeedAsync();
        await edits.SaveProductAsync(product =>
        {
            product["notes"] = "Secret-note";
            product["sizes"] = new JsonArray("S", "M");
            product["stock"] = new JsonObject { ["S"] = 4711 };
            product["issues"] = new JsonArray(new JsonObject
            {
                ["id"] = "one", ["field"] = "fabric", ["status"] = "resolved", ["question"] = "Secret-question",
            });
            product["locales"]!["ru"] = new JsonObject { ["status"] = "draft", ["name"] = "Secret-draft" };
            product["changeSummary"] = "Secret-summary";
        });

        var id = (await client.PublishProductsAsync()).GetProperty("id").GetGuid();
        var release = (await client.DataAsync($"/api/catalogue/releases/{id}")).GetRawText();
        var feed = await visitor.GetStringAsync(Feed);

        foreach (var text in new[] { release.Replace(id.ToString(), "", StringComparison.Ordinal), feed })
        {
            text.Should().NotContain("Secret-").And.NotContain("4711").And.NotContain("photo-0.png");
            text.Should().Contain("in-stock");
        }

        feed.Should().NotContain(CatalogueSignIn.Owner + "\"").And.NotContain("publishedBy");
    }

    private Task SeedAsync()
    {
        return new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
    }

    private async Task<JsonElement> FeedAsync()
    {
        return JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync(Feed));
    }

    private Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, EntityTagHeaderValue? known)
    {
        var request = new HttpRequestMessage(method, path);
        if (known is not null)
        {
            request.Headers.IfNoneMatch.Add(known);
        }

        return visitor.SendAsync(request);
    }
}
