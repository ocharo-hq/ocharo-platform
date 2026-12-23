using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Every save, publish and withdrawal names its person, to members only.</summary>
public sealed class AuthorshipTests : IAsyncLifetime
{
    private const string Products = "/api/catalogue/products";
    private const string Designs = "/api/catalogue/designs";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient editor = null!;
    private HttpClient owner = null!;
    private ReleaseSeeder seeder = null!;

    public Task InitializeAsync()
    {
        seeder = new ReleaseSeeder(host.Factory.Services);
        editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        return Task.CompletedTask;
    }

    public async Task DisposeAsync()
    {
        editor.Dispose();
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task ProductRevision_ShouldNameWhoSavedIt_HoweverItWasSaved()
    {
        await seeder.SeedProductAsync(81);
        var product = $"{Products}/{ReleaseSeeder.ProductId}";
        var edits = new CatalogueEdits(editor);
        await edits.SaveProductAsync(saved =>
        {
            saved["sizes"] = new JsonArray("S");
            saved["pricing"]!["tiers"] = CatalogueEdits.Bands(250_000);
        });
        await owner.DataAsync(HttpMethod.Put, $"{product}/stock", new { expectedRevision = 2, stock = new Dictionary<string, int> { ["S"] = 1 }, madeToOrder = false });
        var locales = (await editor.DataAsync(product)).GetProperty("document").GetProperty("locales");
        await editor.DataAsync(HttpMethod.Put, $"{product}/copy", new { expectedRevision = 3, locales });
        await UploadAsync(owner, product, 4);
        await editor.DataAsync(HttpMethod.Post, $"{product}/revisions/2/restore", new { expectedRevision = 5 });
        await owner.DataAsync(HttpMethod.Post, $"{Products}/bulk/pricing", new { productIds = new[] { ReleaseSeeder.ProductId }, mode = "percent", value = 10 });
        await editor.DataAsync(HttpMethod.Post, $"{Products}/bulk/status", new { productIds = new[] { ReleaseSeeder.ProductId }, status = "draft" });
        var copy = await owner.DataAsync(HttpMethod.Post, $"{product}/duplicate");
        var created = await editor.DataAsync(HttpMethod.Post, Products, new { garmentType = "baska" });

        var history = await editor.DataAsync($"{product}/revisions");

        People(history, "savedBy").Should().Equal("editor", "owner", "editor", "owner", "editor", "owner", "editor", null);
        history[0].GetProperty("savedBy").Text("name").Should().Be("editor");
        (await LatestAsync($"{Products}/{copy.GetProperty("document").Text("id")}/revisions")).Should().Be("owner");
        (await LatestAsync($"{Products}/{created.GetProperty("document").Text("id")}/revisions")).Should().Be("editor");
    }

    [Fact]
    public async Task CollectionAndSettings_ShouldNameWhoSavedThemLast_WhenRead()
    {
        var unsaved = await editor.DataAsync("/api/catalogue/settings");
        await new CatalogueEdits(editor).SaveSettingsAsync(settings => settings["priceNote"] = "Ask us");
        var settings = await new CatalogueEdits(owner).SaveSettingsAsync(settings => settings["priceNote"] = "Ask");
        await new CatalogueEdits(owner).SaveCollectionAsync("spring", "Bahor", []);
        var collection = await new CatalogueEdits(editor).SaveCollectionAsync("spring", "Bahor 2027", [], expectedRevision: 1);

        unsaved.Text("savedBy").Should().BeNull();
        settings.GetProperty("savedBy").Text("subject").Should().Be("owner");
        (await editor.DataAsync("/api/catalogue/settings")).GetProperty("savedBy").Text("subject").Should().Be("owner");
        collection.GetProperty("savedBy").Text("subject").Should().Be("editor");
        People(await owner.DataAsync("/api/catalogue/collections"), "savedBy").Should().Equal("editor");
    }

    [Fact]
    public async Task DesignRevision_ShouldNameWhoSavedArchivedAndRestoredIt_WhenListed()
    {
        await seeder.SeedProductAsync(81);
        var saved = await editor.DataAsync(HttpMethod.Post, Designs, new { title = "Spring", snapshot = ReleaseSeeder.Snapshot() });
        var design = $"{Designs}/{saved.Text("id")}";
        await owner.DataAsync(HttpMethod.Put, design, new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(), expectedRevision = 1 });
        await editor.DataAsync(HttpMethod.Delete, $"{design}?expectedRevision=2");
        await owner.DataAsync(HttpMethod.Post, $"{design}/restore", new { expectedRevision = 3 });
        var copy = await editor.DataAsync(HttpMethod.Post, $"{design}/duplicate", new { });

        People(await editor.DataAsync($"{design}/revisions"), "savedBy").Should().Equal("owner", "editor", "owner", "editor");
        (await LatestAsync($"{Designs}/{copy.Text("id")}/revisions")).Should().Be("editor");
    }

    [Fact]
    public async Task DesignRelease_ShouldNameWhoPreparedPublishedAndWithdrewIt_ToMembersOnly()
    {
        await seeder.SeedProductAsync(81);
        var design = $"{Designs}/{(await seeder.SaveDesignAsync(id: null)).Id}";
        var old = await seeder.PrepareAsync(Guid.Parse(design[(Designs.Length + 1)..]));
        var prepared = (await editor.PrepareReleaseAsync(design)).Text("id");
        await owner.DataAsync(HttpMethod.Post, $"{design}/releases/{prepared}/publish", new { expectedRevision = 1 });
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        var edition = await visitor.GetStringAsync("/api/public/catalogue/editions/spring?locale=en");
        await owner.DataAsync(HttpMethod.Post, $"{design}/withdraw", new { expectedRevision = 1 });

        var releases = await editor.DataAsync($"{design}/releases");

        releases[0].Text("id").Should().Be(prepared);
        People(releases, "preparedBy").Should().Equal("editor", null);
        People(releases, "publishedBy").Should().Equal("owner", null);
        People(releases, "withdrawnBy").Should().Equal("owner", null);
        releases[1].Text("id").Should().Be(old.Id.ToString());
        edition.Should().Contain("Spring selection").And.NotContain("preparedBy").And.NotContain("publishedBy")
            .And.NotContain("\"editor\"").And.NotContain("excluded");
    }

    private static string?[] People(JsonElement rows, string member)
    {
        return rows.EnumerateArray()
            .Select(row => row.TryGetProperty(member, out var person) ? person.Text("subject") : null)
            .ToArray();
    }

    private async Task<string?> LatestAsync(string path)
    {
        return People(await editor.DataAsync(path), "savedBy")[0];
    }

    private static async Task UploadAsync(HttpClient client, string product, int expectedRevision)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(CatalogueHarness.Png(200));
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "front.png");
        form.Add(new StringContent("cutout"), "role");
        form.Add(new StringContent($"{expectedRevision}"), "expectedRevision");
        using var uploaded = await client.PostAsync($"{product}/media", form);
        uploaded.EnsureSuccessStatusCode();
    }
}
