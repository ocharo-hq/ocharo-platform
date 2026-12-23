using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Reading, publishing and withdrawing product releases over HTTP.</summary>
public sealed class ProductReleaseRouteTests : IAsyncLifetime
{
    private const string Releases = "/api/catalogue/releases";
    private const string Changes = "/api/catalogue/releases/changes";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient owner = null!;
    private CatalogueEdits edits = null!;

    public async Task InitializeAsync()
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        edits = new CatalogueEdits(owner);
    }

    public async Task DisposeAsync()
    {
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Theory]
    [InlineData(CatalogueSignIn.Viewer, HttpStatusCode.OK, HttpStatusCode.Forbidden)]
    [InlineData(CatalogueSignIn.Editor, HttpStatusCode.OK, HttpStatusCode.Forbidden)]
    [InlineData(CatalogueSignIn.Owner, HttpStatusCode.OK, HttpStatusCode.Conflict)]
    [InlineData(CatalogueSignIn.Outsider, HttpStatusCode.Forbidden, HttpStatusCode.Forbidden)]
    [InlineData(null, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized)]
    public async Task Release_ShouldBeWrittenOnlyWithApproval_WhoeverReadsIt(string? person, HttpStatusCode read, HttpStatusCode write)
    {
        var id = (await owner.PublishProductsAsync()).GetProperty("id").GetGuid();
        await owner.DataAsync(HttpMethod.Post, $"{Releases}/{id}/withdraw", new { reason = "Tested" });
        using var client = CatalogueSignIn.CreateClient(host.Factory, person);

        foreach (var path in new[] { Releases, Changes, $"{Releases}/{id}" })
        {
            using var answer = await client.GetAsync(path);
            answer.StatusCode.Should().Be(read, path);
        }

        await client.ProblemAsync(write, HttpMethod.Post, Releases, new { fingerprint = "old", note = "Reviewed" });
        await client.ProblemAsync(write, HttpMethod.Post, $"{Releases}/{id}/withdraw", new { reason = "Again" });
    }

    [Fact]
    public async Task Publish_ShouldKeepWhoAndWhy_WhenTheReleaseIsRead()
    {
        var before = DateTimeOffset.UtcNow.AddSeconds(-1);
        await edits.SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);

        var published = await PublishAsync(await ChangesAsync(), "  New prices  ");
        var row = (await owner.DataAsync(Releases))[0];
        var detail = await owner.DataAsync($"{Releases}/{published.GetProperty("id").GetGuid()}");

        row.GetRawText().Should().Be(published.GetRawText());
        row.Text("revision").Should().Be("1");
        row.Text("note").Should().Be("New prices");
        row.GetProperty("isLive").GetBoolean().Should().BeTrue();
        row.GetProperty("productCount").GetInt32().Should().Be(1);
        row.GetProperty("collectionCount").GetInt32().Should().Be(1);
        row.GetProperty("publishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        row.GetProperty("publishedBy").Text("name").Should().Be(CatalogueSignIn.Owner);
        row.GetProperty("publishedAtUtc").GetDateTimeOffset().Should().BeAfter(before);
        row.Text("withdrawnBy").Should().BeNull();
        detail.GetProperty("release").GetRawText().Should().Be(row.GetRawText());
        detail.GetProperty("snapshot").GetProperty("products")[0].Text("id").Should().Be(ReleaseSeeder.ProductId);
        detail.GetProperty("snapshot").GetProperty("collections")[0].Text("id").Should().Be("spring");
    }

    [Fact]
    public async Task Changes_ShouldNameWhatEntersChangesAndLeaves_WhenProductsWereSaved()
    {
        await edits.SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);
        var first = await ChangesAsync();
        await PublishAsync(first);
        var second = await CopyAsync("Coat");
        await PublishAsync(await ChangesAsync());
        var third = await CopyAsync("Cape");
        await edits.PriceAsync(1);
        await edits.SaveProductAsync(product => product["status"] = "draft", second);
        await edits.SaveCollectionAsync("spring", "Bahor 2027", [ReleaseSeeder.ProductId], expectedRevision: 1);

        var changes = await ChangesAsync();

        first.Text("liveRelease").Should().BeNull();
        Items(first, "products", "added").Should().Equal($"{ReleaseSeeder.ProductId} Vest []");
        Items(first, "collections", "added").Should().Equal("spring Bahor []");
        first.GetProperty("removals").GetArrayLength().Should().Be(0);
        changes.GetProperty("liveRelease").Text("revision").Should().Be("2");
        changes.GetProperty("hasChanges").GetBoolean().Should().BeTrue();
        changes.GetProperty("productCount").GetInt32().Should().Be(2);
        Items(changes, "products", "added").Should().Equal($"{third} Cape []");
        Items(changes, "products", "changed").Should().Equal($"{ReleaseSeeder.ProductId} Vest [pricing]");
        Items(changes, "products", "removed").Should().Equal($"{second} Coat []");
        Items(changes, "collections", "changed").Should().Equal("spring Bahor 2027 [names]");
        Texts(changes, "removals").Should().Equal($"product 'Coat' ({second})");
    }

    [Fact]
    public async Task Publish_ShouldAskFirst_WhenItTakesSomethingOffTheSite()
    {
        var second = await CopyAsync("Coat");
        await edits.SaveCollectionAsync("spring", "Bahor", [second]);
        await PublishAsync(await ChangesAsync());
        await edits.SaveProductAsync(product => product["status"] = "archived", second);
        await edits.SaveProductAsync(product => product["locales"]!["ru"]!["status"] = "draft");
        await edits.SaveCollectionAsync("spring", "Bahor", [], false, 1);
        var changes = await ChangesAsync();

        var problem = await RefusedAsync(changes, "Autumn");
        var before = await FeedIdsAsync();
        var published = await PublishAsync(changes, "Autumn", true);

        problem.Text("reason").Should().Be("publication_would_remove");
        Texts(problem, "removed").Should().BeEquivalentTo(
            "every product in ru",
            $"product 'Coat' ({second})",
            $"product 'Vest' ({ReleaseSeeder.ProductId}) in ru",
            "collection 'Bahor' (spring)");
        Texts(problem, "removed").Should().Equal(Texts(changes, "removals"));
        problem.Text("detail").Should().Contain("product 'Coat'").And.Contain("allowRemovals");
        before.Should().BeEquivalentTo(ReleaseSeeder.ProductId, second);
        published.Text("revision").Should().Be("2");
        (await FeedIdsAsync()).Should().Equal(ReleaseSeeder.ProductId);
    }

    [Fact]
    public async Task Publish_ShouldNameTheWholeSite_WhenEveryProductLeaves()
    {
        await PublishAsync(await ChangesAsync());
        await edits.SaveProductAsync(product => product["status"] = "draft");

        var problem = await RefusedAsync(await ChangesAsync());

        Texts(problem, "removed").Should().Equal("every product", $"product 'Vest' ({ReleaseSeeder.ProductId})");
    }

    [Fact]
    public async Task Publish_ShouldBeReviewedAgain_WhenAProductWasSavedMeanwhile()
    {
        await PublishAsync(await ChangesAsync());
        await edits.PriceAsync(1);
        var reviewed = await ChangesAsync();
        await edits.PriceAsync(2);

        var problem = await RefusedAsync(reviewed);

        problem.Text("reason").Should().Be("changes_outdated");
        (await owner.DataAsync(Releases)).GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Publish_ShouldStillPassWhatWasReviewed_WhenASaveTouchedPrivateFactsOnly()
    {
        var reviewed = await ChangesAsync();
        await edits.SaveProductAsync(product => product["notes"] = "Call the tailor");

        (await PublishAsync(reviewed)).Text("revision").Should().Be("1");
    }

    [Fact]
    public async Task Publish_ShouldBeRefused_WhenTheSiteShowsThisAlready()
    {
        await PublishAsync(await ChangesAsync());
        await edits.SaveProductAsync(product => product["notes"] = "Call the tailor");
        var changes = await ChangesAsync();

        var problem = await RefusedAsync(changes);

        changes.GetProperty("hasChanges").GetBoolean().Should().BeFalse();
        problem.Text("reason").Should().Be("nothing_changed");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    [InlineData("a\0b")]
    public async Task Publish_ShouldAskForANote_WhenItIsMissingOrUnusable(string? note)
    {
        var fingerprint = (await ChangesAsync()).Text("fingerprint");

        var publish = await owner.ProblemAsync(HttpStatusCode.BadRequest, HttpMethod.Post, Releases, new { fingerprint, note });
        var tooLong = await owner.ProblemAsync(
            HttpStatusCode.BadRequest,
            HttpMethod.Post,
            Releases,
            new { fingerprint, note = new string('a', 1001) });

        publish.Text("detail").Should().Contain("Say why");
        tooLong.Text("detail").Should().Contain("1000");
    }

    [Fact]
    public async Task Withdraw_ShouldKeepWhoAndWhy_AndTakeOnlyTheLiveRelease()
    {
        var first = (await PublishAsync(await ChangesAsync())).GetProperty("id").GetGuid();
        await edits.PriceAsync(1);
        var second = (await PublishAsync(await ChangesAsync())).GetProperty("id").GetGuid();

        var replaced = await WithdrawRefusedAsync(HttpStatusCode.Conflict, first, "Wrong prices");
        var silent = await WithdrawRefusedAsync(HttpStatusCode.BadRequest, second, " ");
        var withdrawn = await owner.DataAsync(HttpMethod.Post, $"{Releases}/{second}/withdraw", new { reason = " Wrong prices " });
        var again = await WithdrawRefusedAsync(HttpStatusCode.Conflict, second, "Wrong prices");
        await WithdrawRefusedAsync(HttpStatusCode.NotFound, Guid.NewGuid(), "Wrong prices");

        replaced.Text("reason").Should().Be("release_not_live");
        silent.Text("detail").Should().Contain("Say why");
        withdrawn.GetProperty("isLive").GetBoolean().Should().BeFalse();
        withdrawn.Text("withdrawalReason").Should().Be("Wrong prices");
        withdrawn.GetProperty("withdrawnBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        withdrawn.Text("withdrawnAtUtc").Should().NotBeNull();
        again.Text("reason").Should().Be("release_withdrawn");
        (await FeedIdsAsync()).Should().BeEmpty("a withdrawal does not bring the release before it back");
    }

    [Fact]
    public async Task Release_ShouldNotBeFound_WhenTheIdIsUnknown()
    {
        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{Releases}/{Guid.NewGuid()}");
    }

    private static string[] Items(JsonElement changes, string what, string how)
    {
        return changes.GetProperty(what).GetProperty(how).EnumerateArray()
            .Select(item => $"{item.Text("id")} {item.Text("name")} [{string.Join(", ", Texts(item, "fields"))}]")
            .ToArray();
    }

    private static string[] Texts(JsonElement item, string name)
    {
        return item.GetProperty(name).EnumerateArray().Select(value => value.GetString()!).ToArray();
    }

    private Task<JsonElement> ChangesAsync()
    {
        return owner.DataAsync(Changes);
    }

    private Task<JsonElement> PublishAsync(JsonElement changes, string note = "Reviewed", bool allowRemovals = false)
    {
        return owner.DataAsync(HttpMethod.Post, Releases, Body(changes, note, allowRemovals));
    }

    private Task<JsonElement> RefusedAsync(JsonElement changes, string note = "Reviewed")
    {
        return owner.ProblemAsync(HttpStatusCode.Conflict, HttpMethod.Post, Releases, Body(changes, note, false));
    }

    private Task<JsonElement> WithdrawRefusedAsync(HttpStatusCode status, Guid id, string reason)
    {
        return owner.ProblemAsync(status, HttpMethod.Post, $"{Releases}/{id}/withdraw", new { reason });
    }

    private static object Body(JsonElement changes, string note, bool allowRemovals)
    {
        return new { fingerprint = changes.Text("fingerprint"), note, allowRemovals };
    }

    private async Task<string> CopyAsync(string name)
    {
        var copy = await owner.DataAsync(HttpMethod.Post, $"/api/catalogue/products/{ReleaseSeeder.ProductId}/duplicate");
        var id = copy.GetProperty("document").Text("id")!;
        await edits.SaveProductAsync(
            product =>
            {
                product["status"] = "active";
                foreach (var locale in new[] { "uz", "en" })
                {
                    product["locales"]![locale] = new JsonObject { ["status"] = "approved", ["name"] = name };
                }

                product["locales"]!["ru"] = new JsonObject { ["status"] = "draft" };
            },
            id);
        return id;
    }

    private async Task<string[]> FeedIdsAsync()
    {
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        var feed = JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=en"));
        return feed.GetProperty("products").EnumerateArray().Select(product => product.Text("id")!).ToArray();
    }
}
