using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Extensions;

/// <summary>Extends WoD Files with the questions Catalogue asks about a file it recorded.</summary>
internal static class FileStoreExtensions
{
    /// <summary>Tells whether Files refused a call because it no longer holds the file.</summary>
    /// <param name="error">The Files failure.</param>
    public static bool IsFileMissing(this AppError error)
    {
        return error.Type is AppErrorType.NotFound or AppErrorType.FileNotFound;
    }

    /// <summary>Tells whether Files still serves a file, restoring one deleted within its retention.</summary>
    /// <param name="store">The Files store.</param>
    /// <param name="id">The file.</param>
    /// <param name="ct">The token that cancels the calls.</param>
    public static async Task<bool> TryKeepAsync(
        this IFileStoreBroker store,
        FileId id,
        CancellationToken ct)
    {
        return await store.GetAsync(id, ct) switch
        {
            Result<FileModel>.Success { Value.DeletedAtUtc: null } => true,
            Result<FileModel>.Success => await store.RestoreAsync(id, ct) is Result<FileModel>.Success,
            Result<FileModel>.Failure { Error: var error } when !error.IsFileMissing() =>
                throw FilesMediaStore.Refusal(error),
            _ => false,
        };
    }

    /// <summary>Tells whether Files still serves a file with the bytes Catalogue stored.</summary>
    /// <param name="store">The Files store.</param>
    /// <param name="id">The file.</param>
    /// <param name="sha256">The SHA-256 of the bytes Catalogue stored.</param>
    /// <param name="ct">The token that cancels the call.</param>
    public static async Task<MediaCheck> CheckAsync(
        this IFileStoreBroker store,
        FileId id,
        string sha256,
        CancellationToken ct)
    {
        // Files hashed the bytes on upload; the check confirms the file is still there, ready and the same.
        return await store.GetAsync(id, ct) switch
        {
            // Files answers a deleted file too, so a release never publishes a file its link would not serve.
            Result<FileModel>.Success { Value.DeletedAtUtc: not null } => MediaCheck.Missing,
            Result<FileModel>.Success { Value: { State: FileState.Ready } file } =>
                file.Sha256 == sha256 ? MediaCheck.Ok : MediaCheck.Corrupt,
            Result<FileModel>.Success => MediaCheck.Corrupt,
            Result<FileModel>.Failure { Error: var error } when error.IsFileMissing() => MediaCheck.Missing,
            _ => MediaCheck.Unavailable,
        };
    }
}
