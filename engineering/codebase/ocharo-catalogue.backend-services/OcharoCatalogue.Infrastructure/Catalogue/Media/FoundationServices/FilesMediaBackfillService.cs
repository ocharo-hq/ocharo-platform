using Microsoft.Extensions.Logging;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;
using WoD.Sdk.Beta.Be.Files;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;

/// <summary>Provides the fill of the file ids of images and release artifacts stored before WoD Files.</summary>
/// <remarks>Files match by SHA-256; one not moved yet is still read from the blob folder or the database.</remarks>
public sealed partial class FilesMediaBackfillService(
    ICatalogueRepository repository,
    IDesignRepository designs,
    IFileStoreBroker files,
    ILogger<FilesMediaBackfillService> logger)
{
    /// <summary>Fills every file id Files can match.</summary>
    /// <param name="ct">The token that cancels the run.</param>
    public async Task RunAsync(CancellationToken ct)
    {
        var waiting = (await repository.GetMediaWithoutFileAsync(ct))
            .Select(record => record.Sha256)
            .ToHashSet(StringComparer.Ordinal);
        var artifacts = new Dictionary<string, string>(
            await designs.AssetsWithoutFileAsync(ct),
            StringComparer.Ordinal);
        if (waiting.Count == 0 && artifacts.Count == 0)
        {
            return;
        }

        var filled = 0;
        string? cursor = null;
        do
        {
            var query = new FileQuery
            {
                AppId = CatalogueFiles.AppId,
                Cursor = cursor,
                Limit = FilesConstants.MaxPageSize,
            };
            var page = await files.ListAsync(query, ct);
            if (page is Result<FilePage>.Failure failure)
            {
                LogFileListingRefused(failure.Error.Type);
                return;
            }

            var (items, next) = page is Result<FilePage>.Success success
                ? (success.Value.Items, success.Value.NextCursor)
                : ([], null);
            foreach (var file in items)
            {
                if (waiting.Remove(file.Sha256))
                {
                    await repository.SetMediaFileAsync(
                        file.Sha256,
                        file.Id.ToString(),
                        ct);
                    filled++;
                }

                if (artifacts.Remove(file.Sha256, out var contentType))
                {
                    var record = new CatalogueReleaseFileRecord
                    {
                        Sha256 = file.Sha256,
                        ContentType = contentType,
                        FileId = file.Id.ToString(),
                    };
                    await designs.SaveReleaseFileAsync(record, ct);
                    filled++;
                }
            }

            cursor = next;
        }
        while (cursor is not null && (waiting.Count > 0 || artifacts.Count > 0));

        if (filled > 0 || waiting.Count > 0 || artifacts.Count > 0)
        {
            LogFileIdsFilled(
                filled,
                waiting.Count,
                artifacts.Count);
        }
    }

    [LoggerMessage(EventId = 8285, Level = LogLevel.Warning,
        Message = "File ids stay unfilled, WoD Files answered {ErrorType}; the next start tries again")]
    private partial void LogFileListingRefused(AppErrorType errorType);

    [LoggerMessage(EventId = 8286, Level = LogLevel.Information,
        Message = "Filled {UpdatedCount} file ids from WoD Files; {WaitingImageCount} images still read the blob "
            + "folder, {WaitingArtifactCount} release artifacts the database")]
    private partial void LogFileIdsFilled(
        int updatedCount,
        int waitingImageCount,
        int waitingArtifactCount);
}
