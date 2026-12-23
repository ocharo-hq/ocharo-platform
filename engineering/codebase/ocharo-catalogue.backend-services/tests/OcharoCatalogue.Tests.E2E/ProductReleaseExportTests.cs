using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The JSON export holds every product release, with what it shows while that is kept.</summary>
public sealed class ProductReleaseExportTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public async ValueTask DisposeAsync()
    {
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Export_ShouldHoldEveryRelease_WithItsContentAndItsImages()
    {
        var images = await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81, 82);
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var first = await owner.PublishProductsAsync();

        // The product drops an image, so from here on only release 1 names it.
        await new CatalogueEdits(owner).SaveProductAsync(product => product["media"]!.AsArray().RemoveAt(1));
        var second = await owner.PublishProductsAsync();
        await owner.DataAsync(HttpMethod.Post, $"/api/catalogue/releases/{second.Text("id")}/withdraw", new { reason = "Wrong image" });

        using var answer = await owner.GetAsync("/api/catalogue/export/catalogue.json");
        var bundle = JsonSerializer.Deserialize<JsonElement>(await answer.Content.ReadAsStringAsync());

        answer.Content.Headers.ContentDisposition!.FileName.Should().Be("ocharo-catalogue.json");
        var releases = bundle.GetProperty("productReleases");
        releases.EnumerateArray().Select(release => release.Text("revision")).Should().Equal("2", "1");
        releases[1].Text("id").Should().Be(first.Text("id"));
        releases[1].Text("note").Should().Be("Reviewed");
        releases[1].GetProperty("publishedBy").Text("subject").Should().Be(CatalogueSignIn.Owner);
        releases[0].Text("withdrawalReason").Should().Be("Wrong image");
        releases[1].GetProperty("document").GetProperty("products")[0].GetProperty("images").GetArrayLength().Should().Be(2);
        releases[0].GetProperty("document").GetProperty("products")[0].GetProperty("images").GetArrayLength().Should().Be(1);
        bundle.GetProperty("media").EnumerateArray().Select(media => media.Text("sha256"))
            .Should().BeEquivalentTo(images.Select(image => image.Sha256));
    }
}
