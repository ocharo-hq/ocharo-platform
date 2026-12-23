using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Net.Http.Headers;
using SkiaSharp;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A published edition over HTTP: the language it answers in and the previews its reader shows.</summary>
public sealed class PublicEditionRouteTests : IAsyncDisposable
{
    private const string Edition = "/api/public/catalogue/editions/spring";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Edition_ShouldAnswerInItsOwnLanguage_WhenNoLanguageIsAsked()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var french = await seeder.PrepareAsync((await seeder.SaveDesignAsync(locale: "fr")).Id);
        await seeder.PublishAsync(french);
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);

        var only = await ReadAsync(client, Edition);
        var english = await seeder.PrepareAsync((await seeder.SaveDesignAsync(locale: "en")).Id);
        await seeder.PublishAsync(english);
        var several = await ReadAsync(client, Edition);
        var pinned = await ReadAsync(client, $"{Edition}?release={french.Id}");
        using var unknown = await client.GetAsync("/api/public/catalogue/editions/autumn");
        using var other = await client.GetAsync($"{Edition}?locale=uz");

        only.GetProperty("locale").GetString().Should().Be("fr");
        several.GetProperty("locale").GetString().Should().Be("en");
        several.GetProperty("availableLocales").EnumerateArray().Select(item => item.GetString())
            .Should().BeEquivalentTo("en", "fr");
        pinned.GetProperty("id").GetGuid().Should().Be(french.Id);
        unknown.StatusCode.Should().Be(HttpStatusCode.NotFound);
        other.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Edition_ShouldGivePreviewsBesideOriginals_WhenRead()
    {
        var release = await PublishAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);
        var edition = await ReadAsync(client, Edition);
        var image = edition.GetProperty("products")[0].GetProperty("images")[0];
        var page = edition.GetProperty("pdf").GetProperty("pages")[0];
        var address = page.GetProperty("previewUrl").GetString()!;

        using var preview = await client.GetAsync(address);
        using var original = await client.GetAsync(page.GetProperty("imageUrl").GetString());
        var shown = SKBitmap.DecodeBounds(await preview.Content.ReadAsByteArrayAsync());

        image.GetProperty("previewUrl").GetString().Should().Be($"{image.GetProperty("url").GetString()}/preview");
        address.Should().Be($"{Edition}/assets/page-cover.png/preview?locale=en&release={release:D}");
        preview.StatusCode.Should().Be(HttpStatusCode.OK);
        preview.Content.Headers.ContentType?.MediaType.Should().Be("image/webp");
        preview.Content.Headers.ContentDisposition.Should().BeNull();
        preview.Headers.CacheControl?.NoStore.Should().BeTrue();
        Math.Max(shown.Width, shown.Height).Should().Be(900);
        original.Content.Headers.ContentType?.MediaType.Should().Be("image/png");
        original.Content.Headers.ContentDisposition?.FileName.Should().Be("ocharo-spring-1.png");
        original.Headers.ETag.Should().NotBe(preview.Headers.ETag);
    }

    [Theory]
    [InlineData("page-cover.pdf")]
    [InlineData("catalogue.pdf")]
    [InlineData("page-other.png")]
    public async Task AssetPreview_ShouldAnswerNotFound_WhenTheAssetIsNoPageImage(string asset)
    {
        var release = await PublishAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);

        using var response = await client.GetAsync($"{Edition}/assets/{asset}/preview?locale=en&release={release}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("page-cover.png/preview")]
    [InlineData("page-cover.png")]
    [InlineData("catalogue.pdf")]
    public async Task AssetRoutes_ShouldAnswerNotModified_WhenTheCallerHoldsTheBytes(string asset)
    {
        var release = await PublishAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);
        var address = $"{Edition}/assets/{asset}?locale=en&release={release}";
        using var first = await client.GetAsync(address);
        using var again = new HttpRequestMessage(HttpMethod.Get, address);
        again.Headers.TryAddWithoutValidation(HeaderNames.IfNoneMatch, first.Headers.ETag!.Tag);

        using var second = await client.SendAsync(again);

        second.StatusCode.Should().Be(HttpStatusCode.NotModified);
    }

    private static async Task<JsonElement> ReadAsync(HttpClient client, string address)
    {
        return (await client.GetFromJsonAsync<JsonElement>(address)).GetProperty("data");
    }

    private async Task<Guid> PublishAsync()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(release);
        return release.Id;
    }
}
