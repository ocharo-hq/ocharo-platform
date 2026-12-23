using System.Net;
using SkiaSharp;

namespace OcharoBrand.Tests.E2E;

/// <summary>An image over 20 megapixels or 8192 pixels a side is refused by a stable <c>brandCode</c>.</summary>
public sealed class ImageLimitTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Theory]
    [InlineData(8193, 1)]
    [InlineData(1, 8193)]
    [InlineData(5000, 4001)]
    public async Task Upload_ShouldAnswerItsOwnCodeAndStoreNothing_WhenTheImageIsOverTheLimits(int width, int height)
    {
        using var owner = await brand.OwnerAsync();
        var bytes = Gray(width, height);

        using var refused = await SeededBrand.UploadAsync(owner, "on-light", bytes);
        using var stored = await owner.GetAsync($"/api/brand/media/{TestArtwork.Sha(bytes)}");

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await SeededBrand.BrandCodeAsync(refused)).Should().Be("image_dimensions_too_large");
        stored.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData(8192, 1)]
    [InlineData(5000, 4000)]
    public async Task Upload_ShouldAcceptTheImage_WhenItIsExactlyAtALimit(int width, int height)
    {
        using var owner = await brand.OwnerAsync();

        using var accepted = await SeededBrand.UploadAsync(owner, "on-light", Gray(width, height));

        accepted.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    /// <summary>A plain grey PNG of any size.</summary>
    private static byte[] Gray(int width, int height)
    {
        using var bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Gray8, SKAlphaType.Opaque));
        bitmap.Erase(new SKColor(128, 128, 128));
        using var encoded = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        return encoded.ToArray();
    }
}
