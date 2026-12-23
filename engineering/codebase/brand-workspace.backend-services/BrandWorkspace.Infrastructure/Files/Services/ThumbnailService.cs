using BrandWorkspace.Application.Files.Constants;
using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Files.Services;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Infrastructure.Files.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Media.Images;

namespace BrandWorkspace.Infrastructure.Files.Services;

/// <summary>Opens a stored image's thumbnail: its Files variant, else a WebP made from the bytes Desk holds.</summary>
public sealed class ThumbnailService(IDeskFileStore files, IImageService images)
{
    /// <summary>Holds how many thumbnails are made at once; each keeps an image's bytes and pixels in memory.</summary>
    public const int MaximumDecodes = 2;

    private const string ContentType = "image/webp";

    private static readonly SemaphoreSlim Decodes = new(MaximumDecodes, MaximumDecodes);

    /// <summary>Opens the thumbnail; <paramref name="read"/> runs only once a decode may start.</summary>
    public async Task<Result<StoredContent>> OpenAsync(
        string contentType,
        string? fileId,
        Func<CancellationToken, Task<Result<byte[]>>> read,
        CancellationToken token)
    {
        if (!contentType.StartsWith("image/", StringComparison.Ordinal)) return Missing();
        if (files.IsEnabled && fileId is not null)
        {
            var link = await files.LinkAsync(fileId, DeskFiles.ThumbnailWidth, download: false, token);
            return Result<StoredContent>.Ok(new StoredContent(ContentType, link, null));
        }
        await Decodes.WaitAsync(token);
        try
        {
            Result<byte[]> stored = await read(token);
            if (stored.IsFailure(out AppError? error, out var bytes)) return Result<StoredContent>.Fail(error);
            ImageResult thumbnail = await images.ThumbnailAsync(bytes, token);
            return Result<StoredContent>.Ok(new StoredContent(ContentType, null, thumbnail.Content.ToArray()));
        }
        catch (ImageRejectedException)
        {
            return Missing();
        }
        finally
        {
            Decodes.Release();
        }
    }

    private static Result<StoredContent> Missing() =>
        Result<StoredContent>.Fail(DeskErrors.NotFound("This media has no thumbnail."));
}
