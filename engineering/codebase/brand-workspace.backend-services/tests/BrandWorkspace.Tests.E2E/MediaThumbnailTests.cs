using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using AwesomeAssertions;
using SkiaSharp;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Thumbnails of preparation images and brand media, made from bytes PostgreSQL holds.</summary>
public sealed class MediaThumbnailTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Thumbnails_ShouldBeSmallAndPrivatelyCached_ForThoseWhoReadTheOriginal()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var organization = $"/api/organizations/{shop.Owner.OrganizationId}";
        var bytes = Png(900, 600);
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "fixture.png");
        form.Add(new StringContent("Generated test pixels"), "provenance");
        var mediaId = (await CommerceShop.DataAsync(await shop.Client.PostAsync($"{organization}/media", form)))
            .GetProperty("id").GetGuid();
        await CommerceShop.DataAsync(await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/media",
            new
            {
                expectedRevision = 1,
                mediaId,
                provenance = new { kind = "photo", approvedForPublication = false },
            }));
        var sha256 = Convert.ToHexStringLower(SHA256.HashData(bytes));
        string[] originals = [$"{organization}/media/{mediaId}", $"{shop.Path}/media/{sha256}"];
        var stranger = await fixture.CreateOwnerAsync();
        using var strangerClient = await fixture.LoginAsync(stranger);

        await fixture.SetRoleAsync(shop.Owner, "viewer");
        foreach (var original in originals)
        {
            using var thumbnail = await shop.Client.GetAsync($"{original}/thumbnail");
            thumbnail.StatusCode.Should().Be(HttpStatusCode.OK, original);
            thumbnail.Content.Headers.ContentType!.MediaType.Should().Be("image/webp");
            thumbnail.Headers.GetValues("X-Content-Type-Options").Should().Equal("nosniff");
            PrivatelyCached(thumbnail.Headers.CacheControl);
            using var preview = SKBitmap.Decode(await thumbnail.Content.ReadAsByteArrayAsync());
            (preview.Width, preview.Height).Should().Be((480, 320));

            using var refused = await strangerClient.GetAsync($"{original}/thumbnail");
            refused.StatusCode.Should().Be(HttpStatusCode.NotFound);
            refused.Headers.CacheControl!.NoStore.Should().BeTrue("a refusal is never cached");
        }
    }

    [Fact]
    public async Task Thumbnail_ShouldAnswer404_WhenTheMediaIsUnknownOrNoImage()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        await shop.AttachAsync(await shop.DesignAsync("season", "en", pdf: true), 1, pdf: true);
        var pdf = (await shop.DraftAsync()).GetProperty("snapshot").GetProperty("catalogueEditions")[0]
            .GetProperty("pdfSha256").GetString();
        string[] missing =
        [
            $"/api/organizations/{shop.Owner.OrganizationId}/media/{Guid.NewGuid()}",
            $"{shop.Path}/media/{new string('a', 64)}",
            $"{shop.Path}/media/not-a-hash",
            $"{shop.Path}/media/{pdf}",
        ];

        foreach (var path in missing)
        {
            using var answer = await shop.Client.GetAsync($"{path}/thumbnail");
            answer.StatusCode.Should().Be(HttpStatusCode.NotFound, path);
            answer.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
            JsonDocument.Parse(await answer.Content.ReadAsStringAsync()).RootElement
                .GetProperty("code").GetString().Should().Be("NotFound");
            answer.Headers.CacheControl!.NoStore.Should().BeTrue();
        }
    }

    private static void PrivatelyCached(CacheControlHeaderValue? cache)
    {
        cache!.Private.Should().BeTrue();
        cache.NoStore.Should().BeFalse();
        cache.MaxAge.Should().BeGreaterThan(TimeSpan.Zero);
    }

    private static byte[] Png(int width, int height)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(SKColors.CornflowerBlue);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }
}
