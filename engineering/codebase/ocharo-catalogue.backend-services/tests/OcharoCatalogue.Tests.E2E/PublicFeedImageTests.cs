using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What a site reading the public feed learns about an image before it loads it.</summary>
public sealed class PublicFeedImageTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Feed_ShouldGiveEachImageItsSizeAndPreview_WhetherOrNotItHasOne(bool hasPreview)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var stored = await scope.ServiceProvider.GetRequiredService<IMediaStore>().StoreAsync(CatalogueHarness.Png(82), CancellationToken.None);
        var ready = ProductFixtures.Ready();
        var product = ready with
        {
            Media = [ready.Media[0] with { Sha256 = stored.Sha256, Width = 60, Height = 90, HasPreview = hasPreview }],
            Locales = ready.Locales with { En = ProductFixtures.Approved("Vest") },
        };
        await scope.ServiceProvider.GetRequiredService<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(product, 1, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow),
            "Seed",
            CancellationToken.None);
        await new ReleaseSeeder(host.Factory.Services).ProductReleases.PublishNowAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);

        var feed = await client.GetFromJsonAsync<JsonElement>("/api/public/catalogue?locale=en");
        var image = feed.GetProperty("products")[0].GetProperty("images")[0];
        using var preview = await client.GetAsync(image.GetProperty("previewUrl").GetString());

        image.GetProperty("width").GetInt32().Should().Be(60);
        image.GetProperty("height").GetInt32().Should().Be(90);
        image.GetProperty("previewUrl").GetString().Should().Be($"/api/catalogue/media/{stored.Sha256}/preview");
        preview.StatusCode.Should().Be(HttpStatusCode.OK);
        preview.Content.Headers.ContentType?.MediaType.Should().StartWith("image/");
    }
}
