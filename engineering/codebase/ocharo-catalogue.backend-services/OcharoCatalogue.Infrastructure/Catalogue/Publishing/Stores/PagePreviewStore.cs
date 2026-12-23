using System.Collections.Concurrent;
using System.Threading.RateLimiting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using WoD.Sdk.Beta.Be.Storage.Core;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;

/// <summary>Stores the web preview of each release page the database holds, made once, a few pages at a time.</summary>
/// <remarks>Register one per host, so its turns bound every decode.</remarks>
public sealed partial class PagePreviewStore(
    IBlobRepository blobs,
    IOptions<CatalogueOptions> options,
    ILogger<PagePreviewStore> logger) : IDisposable
{
    private readonly ConcurrentDictionary<string, SemaphoreSlim> pages = new(StringComparer.Ordinal);

    private readonly ConcurrencyLimiter turns = new(new ConcurrencyLimiterOptions
    {
        PermitLimit = MediaLimits.MaximumParallelPreviews,
        QueueLimit = MediaLimits.MaximumWaitingPreviews,
        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
    });

    /// <summary>Gets a page's preview, made from its image on the first call; null when there is no image.</summary>
    /// <remarks>A call beyond the queue fails as too many requests, naming when to come back.</remarks>
    /// <param name="sha256">The page image's SHA-256.</param>
    /// <param name="readPage">Reads the page image; called only when the preview has to be made.</param>
    /// <param name="ct">The token that cancels the call.</param>
    public async Task<byte[]?> GetAsync(
        string sha256,
        Func<CancellationToken, Task<byte[]?>> readPage,
        CancellationToken ct)
    {
        var path = $"page-previews/{sha256[..2]}/{sha256}-{options.Value.PreviewSize}.webp";
        if (await ReadAsync(path, ct) is { } stored)
        {
            return stored;
        }

        using var turn = await turns.AcquireAsync(1, ct);
        if (!turn.IsAcquired)
        {
            throw CatalogueErrors.PreviewsBusy(MediaLimits.PreviewRetryAfter).ToException();
        }

        var page = pages.GetOrAdd(sha256, _ => new SemaphoreSlim(1, 1));
        await page.WaitAsync(ct);
        try
        {
            // A call that waited behind the same page finds its preview made.
            return await ReadAsync(path, ct) ?? await MakeAsync(
                path,
                readPage,
                ct);
        }
        finally
        {
            pages.TryRemove(sha256, out _);
            page.Release();
        }
    }

    /// <inheritdoc />
    public void Dispose()
    {
        turns.Dispose();
    }

    private async Task<byte[]?> ReadAsync(string path, CancellationToken ct)
    {
        await using var stream = await blobs.OpenReadAsync(path, ct);
        if (stream is null)
        {
            return null;
        }

        var bytes = new byte[stream.Length];
        await stream.ReadExactlyAsync(bytes, ct);
        return bytes;
    }

    private async Task<byte[]?> MakeAsync(
        string path,
        Func<CancellationToken, Task<byte[]?>> readPage,
        CancellationToken ct)
    {
        if (await readPage(ct) is not { } image || MediaPreview.Render(image, options.Value.PreviewSize) is not { } made)
        {
            return null;
        }

        try
        {
            await using var content = new MemoryStream(made, false);
            await blobs.SaveAsync(
                path,
                content,
                MediaPreview.ContentType,
                ct);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            // The reader still gets this one; the next call makes it again.
            LogPreviewNotKept(exception);
        }

        return made;
    }

    [LoggerMessage(EventId = 8290, Level = LogLevel.Warning,
        Message = "A page preview was made but could not be kept; it is made again on the next request")]
    private partial void LogPreviewNotKept(Exception exception);
}
