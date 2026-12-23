using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Each 409 carries a code, so a program tells a stale revision from a rule that refused the write.</summary>
public sealed class ConflictReasonTests : IAsyncLifetime
{
    private const string Designs = "/api/catalogue/designs";
    private const string Product = "/api/catalogue/products/nimcha-v01";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient client = null!;
    private CatalogueEdits edits = null!;

    public async Task InitializeAsync()
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        edits = new CatalogueEdits(client);
    }

    public async Task DisposeAsync()
    {
        client.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task ProductWrite_ShouldSayWhichRuleRefusedIt()
    {
        var taken = new { id = ReleaseSeeder.ProductId, garmentType = "nimcha", variantCode = "v01" };

        (await RefusedAsync(HttpMethod.Post, "/api/catalogue/products", taken)).Should().Be("already_exists");
        (await UploadAsync(81, 1)).Should().Be("duplicate_image");
        (await UploadAsync(90, 7)).Should().Be("stale_revision");
    }

    [Fact]
    public async Task CollectionWrite_ShouldSayWhichRuleRefusedIt()
    {
        await edits.SaveCollectionAsync("spring", "Bahor", []);

        (await RefusedAsync(HttpMethod.Post, "/api/catalogue/collections", new { id = "spring", names = new { uz = "Bahor" } }))
            .Should().Be("already_exists");
        (await RefusedAsync(HttpMethod.Delete, "/api/catalogue/collections/spring?expectedRevision=7")).Should().Be("stale_revision");
    }

    [Fact]
    public async Task DesignWrite_ShouldSayWhichRuleRefusedIt()
    {
        var spring = await SaveAsync("spring");
        var autumn = await SaveAsync("autumn");
        object Body(string slug, int? revision) => new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(slug), expectedRevision = revision };

        (await RefusedAsync(HttpMethod.Post, Designs, Body("spring", null))).Should().Be("slug_taken");
        (await RefusedAsync(HttpMethod.Put, autumn, Body("spring", 1))).Should().Be("slug_taken");
        (await RefusedAsync(HttpMethod.Put, spring, Body("spring", 7))).Should().Be("stale_revision");
        (await RefusedAsync(HttpMethod.Post, $"{spring}/restore", new { expectedRevision = 1 })).Should().Be("not_archived");
        (await RefusedAsync(HttpMethod.Delete, $"{spring}?expectedRevision=7")).Should().Be("stale_revision");

        await client.DataAsync(HttpMethod.Delete, $"{spring}?expectedRevision=1");

        (await RefusedAsync(HttpMethod.Put, spring, Body("spring", 2))).Should().Be("archived");
        (await RefusedAsync(HttpMethod.Get, $"{spring}/preparation")).Should().Be("archived");
        (await RefusedAsync(HttpMethod.Post, $"{spring}/withdraw", new { expectedRevision = 2 })).Should().Be("archived");
        (await RefusedAsync(HttpMethod.Post, $"{spring}/restore", new { expectedRevision = 1 })).Should().Be("stale_revision");
        await SaveAsync("spring");
        (await RefusedAsync(HttpMethod.Post, $"{spring}/restore", new { expectedRevision = 2 })).Should().Be("slug_taken");
    }

    [Fact]
    public async Task DesignRelease_ShouldSayWhichRuleRefusedIt()
    {
        var spring = await SaveAsync("spring");
        var release = $"{spring}/releases/{(await client.PrepareReleaseAsync(spring)).Text("id")}/publish";
        var old = new string('0', 64);
        object Metadata(int revision, string? fingerprint) => new { expectedRevision = revision, fingerprint };

        (await RefusedAsync(HttpMethod.Post, $"{spring}/prepare", Metadata(7, old))).Should().Be("stale_revision");
        (await RefusedAsync(HttpMethod.Post, $"{spring}/prepare", Metadata(1, old))).Should().Be("products_changed");
        (await RefusedAsync(HttpMethod.Post, release, new { expectedRevision = 7 })).Should().Be("stale_revision");
        await client.DataAsync(HttpMethod.Post, release, new { expectedRevision = 1 });
        await client.DataAsync(HttpMethod.Post, $"{spring}/withdraw", new { expectedRevision = 1 });
        (await RefusedAsync(HttpMethod.Post, release, new { expectedRevision = 1 })).Should().Be("release_withdrawn");
    }

    [Fact]
    public async Task DesignPublish_ShouldSayTheAddressIsHeld_WhenAnotherDesignStillPublishesThere()
    {
        var first = await SaveAsync("spring");
        await PublishAsync(first, 1);
        await client.DataAsync(
            HttpMethod.Put,
            first,
            new { title = "Spring", snapshot = ReleaseSeeder.Snapshot("summer", "ru"), expectedRevision = 1 });
        var second = await SaveAsync("spring");
        var release = (await client.PrepareReleaseAsync(second)).Text("id");

        (await RefusedAsync(HttpMethod.Post, $"{second}/releases/{release}/publish", new { expectedRevision = 1 })).Should().Be("address_held");
    }

    private async Task<string?> RefusedAsync(HttpMethod method, string path, object? body = null)
    {
        return (await client.ProblemAsync(HttpStatusCode.Conflict, method, path, body)).Text("reason");
    }

    private async Task<string> SaveAsync(string slug)
    {
        var body = new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(slug) };
        return $"{Designs}/{(await client.DataAsync(HttpMethod.Post, Designs, body)).Text("id")}";
    }

    private async Task PublishAsync(string design, int revision)
    {
        var release = (await client.PrepareReleaseAsync(design, revision)).Text("id");
        await client.DataAsync(HttpMethod.Post, $"{design}/releases/{release}/publish", new { expectedRevision = revision });
    }

    private async Task<string?> UploadAsync(byte shade, int expectedRevision)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(CatalogueHarness.Png(shade));
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "front.png");
        form.Add(new StringContent("cutout"), "role");
        form.Add(new StringContent($"{expectedRevision}"), "expectedRevision");
        using var refused = await client.PostAsync($"{Product}/media", form);
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        return JsonSerializer.Deserialize<JsonElement>(await refused.Content.ReadAsStringAsync()).Text("reason");
    }
}
