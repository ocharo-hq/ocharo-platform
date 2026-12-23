using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The feed names the release it answers from, so an empty list says why it is empty.</summary>
public sealed class FeedReleaseTests : IAsyncLifetime
{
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

    [Fact]
    public async Task Feed_ShouldNameItsRelease_WhetherLiveOrWithdrawn()
    {
        var published = await owner.PublishProductsAsync();
        var live = await FeedAsync();
        await owner.DataAsync(HttpMethod.Post, $"/api/catalogue/releases/{published.Text("id")}/withdraw", new { reason = "Wrong prices" });
        var withdrawn = await FeedAsync();

        live.GetProperty("release").EnumerateObject().Select(member => member.Name).Should().Equal("id", "publishedAtUtc", "isWithdrawn");
        live.GetProperty("release").Text("id").Should().Be(published.Text("id"));
        live.GetProperty("release").GetProperty("publishedAtUtc").GetDateTimeOffset()
            .Should().Be(published.GetProperty("publishedAtUtc").GetDateTimeOffset());
        live.GetProperty("release").GetProperty("isWithdrawn").GetBoolean().Should().BeFalse();
        withdrawn.GetProperty("release").Text("id").Should().Be(published.Text("id"));
        withdrawn.GetProperty("release").GetProperty("isWithdrawn").GetBoolean().Should().BeTrue();
        withdrawn.GetProperty("products").GetArrayLength().Should().Be(0);
        withdrawn.GetProperty("collections").GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Feed_ShouldNotLookWithdrawn_WhenAPublishTookTheLastProductOff()
    {
        await owner.PublishProductsAsync();
        await edits.SaveProductAsync(product => product["status"] = "draft");
        var published = await owner.PublishProductsAsync(allowRemovals: true);

        var feed = await FeedAsync();

        feed.GetProperty("products").GetArrayLength().Should().Be(0);
        feed.GetProperty("release").Text("id").Should().Be(published.Text("id"));
        feed.GetProperty("release").GetProperty("isWithdrawn").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task Feed_ShouldKeepTheOrderOfCollections_WhenTheyShareASortOrder()
    {
        foreach (var id in new[] { "winter", "autumn", "spring" })
        {
            await edits.SaveCollectionAsync(id, id, [ReleaseSeeder.ProductId]);
        }

        await owner.PublishProductsAsync();
        var before = await CollectionsAsync();
        await edits.SaveCollectionAsync("autumn", "Kuz", [ReleaseSeeder.ProductId], expectedRevision: 1);
        await owner.PublishProductsAsync();

        before.Should().Equal("autumn", "spring", "winter");
        (await CollectionsAsync()).Should().Equal(before, "a save moves the row in the table, not the collection in the feed");
    }

    private async Task<string[]> CollectionsAsync()
    {
        return (await FeedAsync()).GetProperty("collections").EnumerateArray().Select(item => item.Text("id")!).ToArray();
    }

    private async Task<JsonElement> FeedAsync()
    {
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        return JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=en"));
    }
}
