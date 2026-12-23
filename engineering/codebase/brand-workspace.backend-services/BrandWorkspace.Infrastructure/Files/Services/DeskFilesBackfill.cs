using BrandWorkspace.Application.Foundation.Errors;
using System.Security.Cryptography;
using BrandWorkspace.Application.Files.Constants;
using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Files.Services;
using BrandWorkspace.Application.Files.Repositories;
using BrandWorkspace.Application.Preparation.Models;
using Microsoft.Extensions.Logging;
using WoD.Sdk.Beta.Be.Files;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Uploads;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace BrandWorkspace.Infrastructure.Files.Services;

/// <summary>Fills the file id of rows stored before Files from <c>desk</c> files that carry their reference.</summary>
public sealed partial class DeskFilesBackfill(
    IDeskFileIdRepository rows,
    IFileStoreBroker files,
    IFileReferencesBroker references,
    ILogger<DeskFilesBackfill> logger)
{
    public async Task RunAsync(CancellationToken token)
    {
        var waiting = (await rows.GetWaitingAsync(token))
            .GroupBy(row => row.Sha256, StringComparer.Ordinal)
            .ToDictionary(group => group.Key, group => group.ToList(), StringComparer.Ordinal);
        if (waiting.Count == 0) return;

        var filled = 0;
        string? cursor = null;
        do
        {
            var page = await files.ListAsync(
                new FileQuery { AppId = DeskFiles.AppId, Cursor = cursor, Limit = FilesConstants.MaxPageSize },
                token);
            if (page is Result<FilePage>.Failure failure)
            {
                LogListingFailed(failure.Error.Type);
                return;
            }
            var (items, next) = page is Result<FilePage>.Success success
                ? (success.Value.Items, success.Value.NextCursor)
                : ([], null);
            foreach (var file in items)
            {
                if (file.State != FileState.Ready || !waiting.TryGetValue(file.Sha256, out var candidates)) continue;
                var listed = await references.ListAsync(file.Id, token);
                if (listed is not Result<IReadOnlyList<FileReference>>.Success attached) continue;
                foreach (var row in candidates
                    .Where(row =>
                        attached.Value.Contains(new FileReference(row.Reference.RecordType, row.Reference.RecordId)))
                    .ToList())
                {
                    await rows.FillAsync(row, file.Id.ToString(), token);
                    candidates.Remove(row);
                    filled++;
                }
                if (candidates.Count == 0) waiting.Remove(file.Sha256);
            }
            cursor = next;
        }
        while (cursor is not null && waiting.Count > 0);

        LogFileIdsFilled(filled, waiting.Values.Sum(candidates => candidates.Count));
    }

    [LoggerMessage(EventId = 8320, Level = LogLevel.Warning,
        Message = "File ids stay unfilled, WoD Files answered {ErrorType}; the next start tries again")]
    private partial void LogListingFailed(AppErrorType errorType);

    [LoggerMessage(EventId = 8321, Level = LogLevel.Information,
        Message = "Filled {UpdatedCount} file ids from WoD Files; {WaitingCount} rows still read PostgreSQL")]
    private partial void LogFileIdsFilled(int updatedCount, int waitingCount);
}
