using System.Net;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A save on an older revision is told so first, whatever is wrong with its content now.</summary>
public sealed class StaleSaveTests : IAsyncLifetime
{
    private const string Product = "/api/catalogue/products/nimcha-v01";
    private const string Settings = "/api/catalogue/settings";
    private const string Designs = "/api/catalogue/designs";
    private const string Collections = "/api/catalogue/collections";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient client = null!;
    private CatalogueEdits edits = null!;
    private string[] images = [];

    public async Task InitializeAsync()
    {
        var stored = await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81, 82);
        images = stored.Select(image => image.Sha256).ToArray();
        client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        edits = new CatalogueEdits(client);
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task ProductSave_ShouldSayItIsStale_WhenAColleagueRemovedAnImage()
    {
        var mine = await edits.ProductAsync();
        await edits.SaveProductAsync(product => product["media"]!.AsArray().RemoveAt(1));

        mine["notes"] = "My own edit";
        await ShouldBeStaleAsync(HttpMethod.Put, Product, mine);
    }

    [Fact]
    public async Task ProductSave_ShouldSayItIsStale_WhenItsGarmentTypeWasTakenOutOfTheSettings()
    {
        var mine = await edits.ProductAsync();
        var settings = await edits.SettingsAsync();
        await edits.SaveProductAsync(product => product["garmentType"] = "baska");
        settings["settings"]!["garmentTypes"] = Garments("baska");
        await client.DataAsync(HttpMethod.Put, Settings, settings);

        await ShouldBeStaleAsync(HttpMethod.Put, Product, mine);
    }

    [Fact]
    public async Task StockSave_ShouldSayItIsStale_WhenAColleagueRemovedASize()
    {
        await edits.SaveProductAsync(product => product["sizes"] = new JsonArray("S", "M"));
        await edits.SaveProductAsync(product => product["sizes"] = new JsonArray("S"));
        var body = new { expectedRevision = 2, stock = new Dictionary<string, int> { ["M"] = 3 }, madeToOrder = false };

        await ShouldBeStaleAsync(HttpMethod.Put, $"{Product}/stock", body);
    }

    [Fact]
    public async Task CopySave_ShouldSayItIsStale_WhenItWouldLeaveTheProductWithoutAName()
    {
        await edits.SaveProductAsync(product => product["notes"] = "A colleague's edit");
        var draft = new { status = "draft", name = "Vest" };
        var body = new { expectedRevision = 1, locales = new { uz = draft, ru = draft, en = draft, additional = new { } } };

        await ShouldBeStaleAsync(HttpMethod.Put, $"{Product}/copy", body);
    }

    [Fact]
    public async Task ProductRestore_ShouldSayItIsStale_WhenTheOldGarmentTypeIsGone()
    {
        var settings = await edits.SettingsAsync();
        await edits.SaveProductAsync(product => product["garmentType"] = "baska");
        settings["settings"]!["garmentTypes"] = Garments("baska");
        await client.DataAsync(HttpMethod.Put, Settings, settings);

        await ShouldBeStaleAsync(HttpMethod.Post, $"{Product}/revisions/1/restore", new { expectedRevision = 1 });
    }

    [Fact]
    public async Task CollectionSave_ShouldSayItIsStale_WhenItsContentIsRefusedToo()
    {
        object Body(int? expectedRevision, string name, string product) =>
            new { expectedRevision, id = "spring", names = new { uz = name }, productIds = new[] { product } };
        await client.DataAsync(HttpMethod.Post, Collections, Body(null, "Bahor", ReleaseSeeder.ProductId));
        await client.DataAsync(HttpMethod.Put, $"{Collections}/spring", Body(1, "Bahor 2027", ReleaseSeeder.ProductId));

        await ShouldBeStaleAsync(HttpMethod.Put, $"{Collections}/spring", Body(1, " ", ReleaseSeeder.ProductId));
        await ShouldBeStaleAsync(HttpMethod.Put, $"{Collections}/spring", Body(1, "Bahor", "nimcha-v99"));
    }

    [Fact]
    public async Task SettingsSave_ShouldSayItIsStale_WhenAColleagueAddedAGarmentTypeInUse()
    {
        var first = await edits.SettingsAsync();
        await client.DataAsync(HttpMethod.Put, Settings, first);
        var mine = await edits.SettingsAsync();
        var theirs = await edits.SettingsAsync();
        theirs["settings"]!["garmentTypes"] = Garments("nimcha", "palto");
        await client.DataAsync(HttpMethod.Put, Settings, theirs);
        await client.DataAsync(HttpMethod.Post, "/api/catalogue/products", new { garmentType = "palto" });

        await ShouldBeStaleAsync(HttpMethod.Put, Settings, mine);
    }

    [Fact]
    public async Task SettingsSave_ShouldSayItIsStale_WhenItsContentIsRefusedToo()
    {
        await client.DataAsync(HttpMethod.Put, Settings, await edits.SettingsAsync());
        var mine = await edits.SettingsAsync();
        mine["expectedRevision"] = 0;
        mine["settings"]!["brandName"] = " ";

        await ShouldBeStaleAsync(HttpMethod.Put, Settings, mine);
    }

    [Fact]
    public async Task DesignSave_ShouldSayItIsStale_WhenTheImageItShowsLeftItsProduct()
    {
        var saved = await client.DataAsync(HttpMethod.Post, Designs, Design(null, images[1]));
        var design = $"{Designs}/{saved.GetProperty("id").GetGuid()}";
        await client.DataAsync(HttpMethod.Put, design, Design(1, images[0]));
        await edits.SaveProductAsync(product => product["media"]!.AsArray().RemoveAt(1));

        await ShouldBeStaleAsync(HttpMethod.Put, design, Design(1, images[1]));
    }

    [Fact]
    public async Task Save_ShouldAskForTheRevision_WhenNoneIsSent()
    {
        var mine = await edits.ProductAsync();
        mine.Remove("expectedRevision");

        var problem = await client.ProblemAsync(HttpStatusCode.BadRequest, HttpMethod.Put, Product, mine);

        problem.Text("detail").Should().Contain("expectedRevision");
    }

    private static JsonArray Garments(params string[] keys)
    {
        return new JsonArray(keys.Select(JsonNode (key) => new JsonObject { ["key"] = key, ["uz"] = key, ["ru"] = key, ["en"] = key }).ToArray());
    }

    private static object Design(int? expectedRevision, string image)
    {
        var snapshot = JsonNode.Parse(ReleaseSeeder.Snapshot().GetRawText())!;
        snapshot["pages"]![0]!["elements"] = new JsonArray(new JsonObject
        {
            ["id"] = "photo", ["label"] = "Photo", ["type"] = "image", ["x"] = 0, ["y"] = 0, ["width"] = 50, ["height"] = 50,
            ["src"] = $"/api/catalogue/media/{image}",
        });
        return new { title = "Spring", snapshot, expectedRevision };
    }

    private async Task ShouldBeStaleAsync(HttpMethod method, string path, object body)
    {
        var problem = await client.ProblemAsync(HttpStatusCode.Conflict, method, path, body);

        problem.Text("reason").Should().Be("stale_revision");
        problem.Text("detail").Should().Contain("Reload before saving");
    }
}
