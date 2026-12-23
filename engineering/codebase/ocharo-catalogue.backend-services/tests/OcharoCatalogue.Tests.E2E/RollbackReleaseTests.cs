using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The boot after a rollback: what a build without releases saved meanwhile stays public.</summary>
public sealed class RollbackReleaseTests : IAsyncLifetime
{
    private const string Releases = "/api/catalogue/releases";
    private const string Feed = "/api/public/catalogue?locale=en";

    private readonly Dictionary<string, string?> settings = [];
    private EarlierBuild earlier = null!;

    // Release 1 with one product, one collection and saved settings, all saved by people.
    public async Task InitializeAsync()
    {
        var database = await CatalogueTestDatabase.CreateAsync();
        settings[CatalogueTestDatabase.ConnectionKey] = database;
        earlier = new EarlierBuild(database);
        await OnHostAsync(async owner =>
        {
            await new CatalogueEdits(owner).SaveSettingsAsync(saved => saved["priceNote"] = "Ask us");
            await new CatalogueEdits(owner).SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);
            await owner.PublishProductsAsync();
        }, host => new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81));
    }

    public Task DisposeAsync()
    {
        return Task.CompletedTask;
    }

    [Theory]
    [InlineData("price")]
    [InlineData("settings")]
    [InlineData("collection")]
    [InlineData("new collection")]
    [InlineData("deleted collection")]
    public async Task Boot_ShouldReleaseWhatIsSavedNow_WhenABuildWithoutReleasesSavedSince(string what)
    {
        await (what switch
        {
            "price" => earlier.SavePriceAsync(555),
            "settings" => earlier.SavePriceNoteAsync("Ring us"),
            "collection" => earlier.RenameCollectionAsync("spring", "Yoz"),
            "new collection" => earlier.CopyCollectionAsync("spring", "summer"),
            _ => earlier.DeleteCollectionAsync("spring"),
        });

        var (feed, releases) = await BootAsync();
        var (_, again) = await BootAsync();

        ToText(feed).Should().Be(what switch
        {
            "price" => "555, Ask us, spring:Bahor",
            "settings" => "250000, Ring us, spring:Bahor",
            "collection" => "250000, Ask us, spring:Yoz",
            "new collection" => "250000, Ask us, spring:Bahor, summer:Bahor",
            _ => "250000, Ask us",
        });
        releases.GetArrayLength().Should().Be(2);
        releases[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue();
        releases[0].GetProperty("isLive").GetBoolean().Should().BeTrue();
        releases[0].Text("note").Should().StartWith("Release after a rollback");
        releases[0].Text("publishedBy").Should().BeNull();
        releases[1].GetProperty("isMadeBySystem").GetBoolean().Should().BeFalse();
        again.GetArrayLength().Should().Be(2, "the release answers for every save before it");
    }

    [Fact]
    public async Task Boot_ShouldMakeOneRelease_WhenSeveralHostsStartAtOnce()
    {
        await earlier.SavePriceAsync(555);

        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(BootAsync)));
        var (feed, releases) = await BootAsync();

        releases.GetArrayLength().Should().Be(2);
        ToText(feed).Should().StartWith("555,");
    }

    [Fact]
    public async Task Boot_ShouldReleaseNothing_WhenPeopleSavedOnThisBuildOnly()
    {
        await OnHostAsync(async owner =>
        {
            var edits = new CatalogueEdits(owner);
            await edits.PriceAsync(1);
            await edits.SaveSettingsAsync(saved => saved["priceNote"] = "Ring us");
            await edits.SaveCollectionAsync("summer", "Yoz", []);
            await owner.DataAsync(HttpMethod.Delete, "/api/catalogue/collections/spring?expectedRevision=1");
        });

        var (feed, releases) = await BootAsync();

        releases.GetArrayLength().Should().Be(1, "their changes wait for a publish");
        ToText(feed).Should().Be("250000, Ask us, spring:Bahor");
    }

    [Fact]
    public async Task Boot_ShouldLeaveTheFeedEmpty_WhenTheReleaseWasWithdrawnBeforeTheRollback()
    {
        await OnHostAsync(async owner =>
        {
            var id = (await owner.DataAsync(Releases))[0].Text("id");
            await owner.DataAsync(HttpMethod.Post, $"{Releases}/{id}/withdraw", new { reason = "Closed for repairs" });
        });
        await earlier.SavePriceAsync(555);

        var (feed, releases) = await BootAsync();

        releases.GetArrayLength().Should().Be(1, "a person took the products down, and only a person puts them back");
        feed.GetProperty("products").GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Boot_ShouldReleaseAnEmptyCatalogue_WhenABuildWithoutReleasesTookTheLastProductDown()
    {
        await earlier.SaveAsDraftAsync();

        var (feed, releases) = await BootAsync();

        releases.GetArrayLength().Should().Be(2);
        feed.GetProperty("products").GetArrayLength().Should().Be(0);
        feed.GetProperty("release").GetProperty("isWithdrawn").GetBoolean().Should().BeFalse();
    }

    private static string ToText(JsonElement feed)
    {
        var product = feed.GetProperty("products")[0];
        var collections = feed.GetProperty("collections").EnumerateArray()
            .Select(collection => $"{collection.Text("id")}:{collection.GetProperty("names").Text("uz")}");
        return string.Join(", ", [product.GetProperty("pricing").Text("retail"), feed.Text("priceNote"), .. collections]);
    }

    private async Task<(JsonElement Feed, JsonElement Releases)> BootAsync()
    {
        await using var host = CatalogueHost.Create(settings);
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var feed = JsonSerializer.Deserialize<JsonElement>(await owner.GetStringAsync(Feed));
        return (feed, await owner.DataAsync(Releases));
    }

    private async Task OnHostAsync(Func<HttpClient, Task> work, Func<CatalogueHost, Task>? seed = null)
    {
        await using var host = CatalogueHost.Create(settings);
        await (seed?.Invoke(host) ?? Task.CompletedTask);
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await work(owner);
    }
}
