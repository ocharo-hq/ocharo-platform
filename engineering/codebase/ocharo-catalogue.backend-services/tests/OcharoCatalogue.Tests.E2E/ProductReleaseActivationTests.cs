using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Putting an older product release back: reviewed and approved as a publish is.</summary>
public sealed class ProductReleaseActivationTests : IAsyncLifetime
{
    private const string Releases = "/api/catalogue/releases";

    private readonly Dictionary<string, string?> settings = [];
    private CatalogueHost host = null!;
    private HttpClient owner = null!;
    private CatalogueEdits edits = null!;
    private string older = null!;

    // Release 1 at 250000, which every test puts back or fails to.
    public async Task InitializeAsync()
    {
        settings[CatalogueTestDatabase.ConnectionKey] = await CatalogueTestDatabase.CreateAsync();
        host = CatalogueHost.Create(settings);
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        edits = new CatalogueEdits(owner);
        older = (await owner.PublishProductsAsync()).Text("id")!;
    }

    public async Task DisposeAsync()
    {
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Activate_ShouldPutTheOlderReleaseBack_AsANewOneThatNamesWhoAndWhy()
    {
        await edits.PriceAsync(1);
        await owner.PublishProductsAsync();
        var changes = await ChangesAsync(older);

        var put = await owner.DataAsync(HttpMethod.Post, $"{Releases}/{older}/activate", Body(changes, note: " Wrong prices "));
        var releases = await owner.DataAsync(Releases);
        var waiting = await owner.DataAsync($"{Releases}/changes");

        changes.GetProperty("liveRelease").Text("revision").Should().Be("2");
        changes.GetProperty("products").GetProperty("changed")[0].GetProperty("fields")[0].GetString().Should().Be("pricing");
        put.Text("revision").Should().Be("3");
        put.Text("sourceReleaseId").Should().Be(older);
        put.Text("note").Should().Be("Wrong prices");
        put.GetProperty("publishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        put.GetProperty("isMadeBySystem").GetBoolean().Should().BeFalse();
        releases.EnumerateArray().Select(release => release.GetProperty("isLive").GetBoolean()).Should().Equal(true, false, false);
        releases[0].GetRawText().Should().Be(put.GetRawText());
        releases[2].Text("sourceReleaseId").Should().BeNull();
        (await FeedAsync()).GetProperty("products")[0].GetProperty("pricing").Text("retail").Should().Be("250000");
        waiting.GetProperty("products").GetProperty("changed").GetArrayLength().Should().Be(1, "the saved price stays as it was");
    }

    [Fact]
    public async Task Activate_ShouldAskFirst_WhenItTakesSomethingOffTheSite()
    {
        var copy = await CopyAsync("Coat");
        await owner.PublishProductsAsync();
        var changes = await ChangesAsync(older);

        var problem = await RefusedAsync(HttpStatusCode.Conflict, older, Body(changes));
        await owner.DataAsync(HttpMethod.Post, $"{Releases}/{older}/activate", Body(changes, allowRemovals: true));

        problem.Text("reason").Should().Be("publication_would_remove");
        problem.GetProperty("removed").GetRawText().Should().Be(changes.GetProperty("removals").GetRawText());
        problem.GetProperty("removed")[0].GetString().Should().Be($"product 'Coat' ({copy})");
        (await FeedAsync()).GetProperty("products").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Activate_ShouldBeReviewedAgain_WhenAnotherReleaseWentLiveMeanwhile()
    {
        await edits.PriceAsync(1);
        await owner.PublishProductsAsync();
        var reviewed = await ChangesAsync(older);
        await edits.PriceAsync(2);
        await owner.PublishProductsAsync();

        var problem = await RefusedAsync(HttpStatusCode.Conflict, older, Body(reviewed));

        problem.Text("reason").Should().Be("changes_outdated");
        (await owner.DataAsync(Releases)).GetArrayLength().Should().Be(3);
    }

    [Fact]
    public async Task Activate_ShouldBeRefused_WhenTheReleaseIsLiveWithdrawnOrUnknown()
    {
        var live = await RefusedAsync(HttpStatusCode.Conflict, older, Body(await ChangesAsync(older)));
        var silent = await RefusedAsync(HttpStatusCode.BadRequest, older, Body(await ChangesAsync(older), note: " "));
        await owner.DataAsync(HttpMethod.Post, $"{Releases}/{older}/withdraw", new { reason = "Wrong prices" });
        var withdrawn = await RefusedAsync(HttpStatusCode.Conflict, older, new { fingerprint = "old", note = "Back", allowRemovals = true });
        var review = await owner.ProblemAsync(HttpStatusCode.Conflict, HttpMethod.Get, $"{Releases}/{older}/changes");

        live.Text("reason").Should().Be("nothing_changed");
        silent.Text("detail").Should().Contain("Say why");
        withdrawn.Text("reason").Should().Be("release_withdrawn");
        review.Text("reason").Should().Be("release_withdrawn");
        await RefusedAsync(HttpStatusCode.NotFound, $"{Guid.NewGuid()}", new { fingerprint = "old", note = "Back" });
        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{Releases}/{Guid.NewGuid()}/changes");
    }

    [Fact]
    public async Task Activate_ShouldNeedApproval_WhoeverReadsTheReview()
    {
        using var editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);

        await editor.DataAsync($"{Releases}/{older}/changes");
        await visitor.ProblemAsync(HttpStatusCode.Unauthorized, HttpMethod.Get, $"{Releases}/{older}/changes");
        await editor.ProblemAsync(HttpStatusCode.Forbidden, HttpMethod.Post, $"{Releases}/{older}/activate", new { note = "Back" });
        await visitor.ProblemAsync(HttpStatusCode.Unauthorized, HttpMethod.Post, $"{Releases}/{older}/activate", new { note = "Back" });
    }

    [Fact]
    public async Task Release_ShouldKeepItsHistoryOnly_OnceTheHostDeletedItsContent()
    {
        await edits.PriceAsync(1);
        await owner.PublishProductsAsync();
        var kept = await owner.DataAsync($"{Releases}/{older}");
        settings["ProductReleases:KeptSnapshotCount"] = "1";
        settings["ProductReleases:SnapshotRetention"] = "00:00:00";
        await using var sweeping = CatalogueHost.Create(settings);
        using var later = CatalogueSignIn.CreateClient(sweeping.Factory, CatalogueSignIn.Owner);

        var swept = await UntilSweptAsync(later);
        var problem = await later.ProblemAsync(HttpStatusCode.Conflict, HttpMethod.Post, $"{Releases}/{older}/activate", Body(kept));
        var releases = await later.DataAsync(Releases);

        kept.GetProperty("release").GetProperty("hasSnapshot").GetBoolean().Should().BeTrue();
        swept.TryGetProperty("snapshot", out _).Should().BeFalse();
        swept.GetProperty("release").Text("note").Should().Be("Reviewed");
        swept.GetProperty("release").Text("productCount").Should().Be("1");
        swept.GetProperty("release").GetProperty("publishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        problem.Text("reason").Should().Be("snapshot_deleted");
        releases.EnumerateArray().Select(release => release.GetProperty("hasSnapshot").GetBoolean()).Should().Equal(true, false);
        (await FeedAsync()).GetProperty("products").GetArrayLength().Should().Be(1);
    }

    private static object Body(JsonElement changes, string note = "Reviewed", bool allowRemovals = false)
    {
        return new { fingerprint = changes.Text("fingerprint"), note, allowRemovals };
    }

    // The job's first pass runs once the host listens, beside the first request.
    private async Task<JsonElement> UntilSweptAsync(HttpClient client)
    {
        for (var attempt = 0; attempt < 100; attempt++)
        {
            var release = await client.DataAsync($"{Releases}/{older}");
            if (!release.TryGetProperty("snapshot", out _))
            {
                return release;
            }

            await Task.Delay(100);
        }

        throw new TimeoutException("The host deleted no old content.");
    }

    private Task<JsonElement> ChangesAsync(string id)
    {
        return owner.DataAsync($"{Releases}/{id}/changes");
    }

    private Task<JsonElement> RefusedAsync(HttpStatusCode status, string id, object body)
    {
        return owner.ProblemAsync(status, HttpMethod.Post, $"{Releases}/{id}/activate", body);
    }

    private async Task<string> CopyAsync(string name)
    {
        var copy = await owner.DataAsync(HttpMethod.Post, $"/api/catalogue/products/{ReleaseSeeder.ProductId}/duplicate");
        var id = copy.GetProperty("document").Text("id")!;
        await edits.SaveProductAsync(
            product =>
            {
                product["status"] = "active";
                product["locales"]!["uz"] = new JsonObject { ["status"] = "approved", ["name"] = name };
                product["locales"]!["en"] = new JsonObject { ["status"] = "approved", ["name"] = name };
            },
            id);
        return id;
    }

    private async Task<JsonElement> FeedAsync()
    {
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        return JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=en"));
    }
}
