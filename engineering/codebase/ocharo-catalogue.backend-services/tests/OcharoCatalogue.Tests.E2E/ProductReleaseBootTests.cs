using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The first product release, which the deployment makes so that the switch empties no site.</summary>
public sealed class ProductReleaseBootTests
{
    private const string Releases = "/api/catalogue/releases";

    [Fact]
    public async Task Boot_ShouldReleaseWhatTheFeedShowed_OnceInTheLifeOfAStore()
    {
        var settings = new Dictionary<string, string?> { [CatalogueTestDatabase.ConnectionKey] = await CatalogueTestDatabase.CreateAsync() };
        await using (var before = CatalogueHost.Create(settings))
        {
            await new ReleaseSeeder(before.Factory.Services).SeedProductAsync(81);
        }

        await new EarlierBuild(settings[CatalogueTestDatabase.ConnectionKey]!).ForgetWhoSavedAsync();
        await using var first = CatalogueHost.Create(settings);
        using var visitor = CatalogueSignIn.CreateClient(first.Factory, null);
        using var owner = CatalogueSignIn.CreateClient(first.Factory, CatalogueSignIn.Owner);
        var feed = JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=en"));
        await new CatalogueEdits(owner).PriceAsync(260_000);
        await using var second = CatalogueHost.Create(settings);
        using var restarted = CatalogueSignIn.CreateClient(second.Factory, CatalogueSignIn.Owner);
        var releases = await restarted.ReleasesAsync();
        var changes = await restarted.DataAsync($"{Releases}/changes");

        feed.GetProperty("products")[0].Text("name").Should().Be("Vest");
        releases.GetArrayLength().Should().Be(1, "a restart releases nothing by itself");
        releases[0].Text("note").Should().StartWith("First release");
        releases[0].Text("publishedBy").Should().BeNull("no person published it");
        changes.GetProperty("products").GetProperty("changed").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Boot_ShouldLeaveTheFeedEmpty_WhenTheReleaseWasWithdrawnOnPurpose()
    {
        var settings = new Dictionary<string, string?> { [CatalogueTestDatabase.ConnectionKey] = await CatalogueTestDatabase.CreateAsync() };
        await using (var before = CatalogueHost.Create(settings))
        {
            await new ReleaseSeeder(before.Factory.Services).SeedProductAsync(81);
            using var owner = CatalogueSignIn.CreateClient(before.Factory, CatalogueSignIn.Owner);
            var id = (await owner.PublishProductsAsync()).Text("id");
            await owner.DataAsync(HttpMethod.Post, $"{Releases}/{id}/withdraw", new { reason = "Closed for repairs" });
        }

        await using var after = CatalogueHost.Create(settings);
        using var visitor = CatalogueSignIn.CreateClient(after.Factory, null);
        var feed = JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=en"));

        feed.GetProperty("products").GetArrayLength().Should().Be(0);
    }
}
