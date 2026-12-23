using BrandWorkspace.Application.Files.Constants;
using WoD.Sdk.Beta.Be.Media.Images;

namespace BrandWorkspace.Infrastructure.Files.Extensions;

/// <summary>Makes thumbnails with the image service.</summary>
public static class ImageServiceExtensions
{
    /// <summary>Makes an upright WebP at most <see cref="DeskFiles.ThumbnailWidth"/> on its longest side.</summary>
    public static Task<ImageResult> ThumbnailAsync(this IImageService images, byte[] bytes, CancellationToken token)
    {
        return images.EditAsync(new MemoryStream(bytes, false), new ImageEditSpec
        {
            AutoOrient = true,
            Resize = new ImageResizeSpec
            {
                Width = DeskFiles.ThumbnailWidth,
                Height = DeskFiles.ThumbnailWidth,
                Fit = ImageFit.Max,
                Upscale = false,
            },
            Output = new ImageOutputSpec { Format = ImageFormat.Webp, Quality = 78 },
        }, token);
    }
}
