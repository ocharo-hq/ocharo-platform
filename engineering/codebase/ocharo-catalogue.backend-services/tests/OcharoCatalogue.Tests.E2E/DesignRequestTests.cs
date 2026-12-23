using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SkiaSharp;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Design, release and image requests that must answer the caller plainly.</summary>
public sealed class DesignRequestTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Theory]
    [InlineData("releases")]
    [InlineData("revisions")]
    public async Task DesignLists_ShouldAnswerNotFound_WhenTheDesignIsUnknown(string list)
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Viewer);

        using var response = await client.GetAsync($"/api/catalogue/designs/{Guid.NewGuid()}/{list}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Releases_ShouldBeEmpty_WhenNothingWasPrepared()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Viewer);

        var releases = await client.GetFromJsonAsync<JsonElement>($"/api/catalogue/designs/{design.Id}/releases");

        releases.GetProperty("data").GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Save_ShouldBeRefused_WhenAPageNamesItsRevisionAsText()
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var text = ReleaseSeeder.Snapshot(catalogueSource: new { productId = ReleaseSeeder.ProductId, productRevision = "1" });
        var number = ReleaseSeeder.Snapshot(catalogueSource: new { productId = ReleaseSeeder.ProductId, productRevision = 1 });

        using var refused = await client.PostAsJsonAsync("/api/catalogue/designs", new { title = "Spring", snapshot = text });
        using var saved = await client.PostAsJsonAsync("/api/catalogue/designs", new { title = "Spring", snapshot = number });

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        saved.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Withdraw_ShouldTakeTheEditionDown_WhenTheDesignWasEditedMeanwhile()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var design = await seeder.SaveDesignAsync();
        await seeder.PublishAsync(await seeder.PrepareAsync(design.Id));
        await seeder.SaveDesignAsync(id: design.Id, expectedRevision: 1);
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);

        using var withdrawn = await client.PostAsJsonAsync(
            $"/api/catalogue/designs/{design.Id}/withdraw",
            new { expectedRevision = 1 });
        using var edition = await client.GetAsync("/api/public/catalogue/editions/spring?locale=en");

        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent);
        edition.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Upload_ShouldBeRefused_WhenTheImageIsDamagedOrTooLargeToDecode()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var created = await client.PostAsJsonAsync("/api/catalogue/products", new { garmentType = "nimcha" });
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>())
            .GetProperty("data").GetProperty("document").GetProperty("id").GetString()!;

        using var header = await UploadAsync(client, id, CatalogueHarness.Png(90)[..12]);
        using var huge = await UploadAsync(client, id, Blank(10_000, 6_500));
        using var whole = await UploadAsync(client, id, CatalogueHarness.Png(90));

        header.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        huge.StatusCode.Should().Be(HttpStatusCode.RequestEntityTooLarge);
        whole.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private static async Task<HttpResponseMessage> UploadAsync(HttpClient client, string id, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "front.png");
        form.Add(new StringContent("cutout"), "role");
        return await client.PostAsync($"/api/catalogue/products/{id}/media", form);
    }

    private static byte[] Blank(int width, int height)
    {
        using var bitmap = new SKBitmap(width, height, SKColorType.Gray8, SKAlphaType.Opaque);
        using var data = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
