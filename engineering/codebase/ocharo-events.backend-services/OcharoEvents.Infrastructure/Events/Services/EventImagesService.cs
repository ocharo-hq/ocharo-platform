using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Events.Settings;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Events.Services;

/// <summary>Provides the link to an event's image: SCFD's copy in WoD Files, else the source link.</summary>
/// <remarks>Described in <c>Events/Events.md</c> of the API project.</remarks>
public sealed partial class EventImagesService(
    EventsApiService events,
    IServiceProvider services,
    EventsSettings eventsSettings,
    FilesSettings files,
    IMemoryCache cache,
    ILogger<EventImagesService> logger)
{
    /// <summary>Holds how long the signed URL stays valid; a browser follows it at once.</summary>
    public static readonly TimeSpan LinkLifetime = TimeSpan.FromMinutes(5);

    /// <summary>Holds how long a signed URL is reused; with the browser's minute it stays in its life.</summary>
    public static readonly TimeSpan LinkReuse = TimeSpan.FromMinutes(3);

    /// <summary>Gets the address of an event's image: the signed URL, else the source link.</summary>
    /// <param name="organizationId">The organization the request was admitted for.</param>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="index">The image's position in the event's <c>facts.images</c>.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The address, or why there is none.</returns>
    public async Task<Result<Uri>> GetImageLinkAsync(
        Guid organizationId, string catalog, Guid eventId, int index, CancellationToken token)
    {
        // Ahead of the cache: a catalog this service does not serve never reaches a cached link.
        if (EventsCatalogGuard.Refusal(eventsSettings, catalog) is { } refusal)
            return Result<Uri>.Fail(refusal);

        var key = (nameof(EventImagesService), organizationId, eventId, index);
        if (cache.TryGetValue(key, out Uri? reused) && reused is not null)
            return Result<Uri>.Ok(reused);

        var read = await events.GetEventAsync(catalog, eventId, token);
        if (read is not Result<EventModel>.Success { Value: var model })
            return Result<Uri>.Fail(((Result<EventModel>.Failure)read).Error);

        var images = model.Facts.Images;
        if (index < 0 || index >= images.Count || string.IsNullOrWhiteSpace(images[index].FileRef))
            return Result<Uri>.Fail(OcharoEventsErrors.NotFound("The image was not found."));
        var image = images[index];

        if (files.IsConfigured() && FileId.TryParse(image.FileRef, out var fileId)
            && await TryIssueAsync(fileId, eventId, token) is { } signed)
        {
            // Signed links only: the source link and every refusal are asked for again.
            cache.Set(key, signed, LinkReuse);
            return Result<Uri>.Ok(signed);
        }

        return SourceLink(image.Url) is { } source
            ? Result<Uri>.Ok(source)
            : Result<Uri>.Fail(OcharoEventsErrors.NotFound("The image was not found."));
    }

    /// <summary>Asks Files for the signed URL within the link timeout; a caller's cancel still cancels.</summary>
    /// <param name="fileId">The stored copy.</param>
    /// <param name="eventId">The event, for the log.</param>
    /// <param name="token">The caller's token.</param>
    /// <returns>The signed URL; null when Files refuses, fails or answers too late.</returns>
    private async Task<Uri?> TryIssueAsync(FileId fileId, Guid eventId, CancellationToken token)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(files.LinkTimeout);
        try
        {
            // Resolved only now: an unconfigured Files client refuses to build, and the copies are optional.
            var urls = services.GetRequiredService<IFileUrlsBroker>();
            var issued = await urls.IssueAsync(
                fileId, new UrlSpec { Lifetime = LinkLifetime, Disposition = FileDisposition.Inline }, timeout.Token);
            if (issued is Result<SignedFileUrl>.Success { Value: var link })
                return link.Url;
            LogLinkRefused(eventId, ((Result<SignedFileUrl>.Failure)issued).Error.Type);
        }
        catch (Exception exception) when (exception is not OperationCanceledException || !token.IsCancellationRequested)
        {
            LogLinkFailed(eventId, exception.GetType().Name);
        }
        return null;
    }

    /// <summary>Reads an image's source <c>url</c> as a link: absolute https with no credentials.</summary>
    /// <param name="url">The image's source URL.</param>
    /// <returns>The link; null when the URL is not one a browser may be sent to.</returns>
    private static Uri? SourceLink(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var link) && link.Scheme == Uri.UriSchemeHttps && link.UserInfo.Length == 0
            ? link
            : null;

    [LoggerMessage(EventId = 1101, Level = LogLevel.Warning,
        Message = "Files refused a signed link for an image of event {CatalogEventId} ({ErrorType}); "
            + "answering the source link")]
    private partial void LogLinkRefused(Guid catalogEventId, AppErrorType errorType);

    [LoggerMessage(EventId = 1102, Level = LogLevel.Warning,
        Message = "Files did not answer for an image of event {CatalogEventId} ({ExceptionType}); "
            + "answering the source link")]
    private partial void LogLinkFailed(Guid catalogEventId, string exceptionType);
}
