using OcharoCatalogue.Domain.Catalogue.Entities;
using SkiaSharp;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;

/// <summary>Maps an image to its web preview.</summary>
public static class MediaPreview
{
    /// <summary>Holds the type every web preview has.</summary>
    public const string ContentType = "image/webp";

    private const int Quality = 82;

    /// <summary>Tells whether <paramref name="record"/> has a preview: one kept in WoD Files always has.</summary>
    /// <param name="record">The stored image.</param>
    public static bool Exists(MediaBlobRecord record)
    {
        return record.PreviewPath is not null || record.FileId is not null;
    }

    /// <summary>Maps image bytes to a WebP preview, alpha preserved; null when they do not decode.</summary>
    /// <param name="bytes">The image bytes.</param>
    /// <param name="longest">The preview's longest side in pixels; a smaller image keeps its size.</param>
    public static byte[]? Render(byte[] bytes, int longest)
    {
        using var source = SKBitmap.Decode(bytes);
        if (source is null)
        {
            return null;
        }

        var scale = Math.Min(1.0, longest / (double)Math.Max(source.Width, source.Height));
        var info = new SKImageInfo(
            Math.Max(1, (int)Math.Round(source.Width * scale)),
            Math.Max(1, (int)Math.Round(source.Height * scale)),
            SKColorType.Rgba8888,
            SKAlphaType.Premul);
        using var resized = scale < 1.0
            ? source.Resize(info, new SKSamplingOptions(SKCubicResampler.Mitchell))
            : source.Copy();
        if (resized is null)
        {
            return null;
        }

        using var image = SKImage.FromBitmap(resized);
        using var data = image.Encode(SKEncodedImageFormat.Webp, Quality);
        return data?.ToArray();
    }
}
