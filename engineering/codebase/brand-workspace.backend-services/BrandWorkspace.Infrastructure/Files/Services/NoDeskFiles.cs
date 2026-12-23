using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Files.Services;
using BrandWorkspace.Application.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace BrandWorkspace.Infrastructure.Files.Services;

/// <summary>The store of a run without WoD Files: every byte stays in PostgreSQL.</summary>
public sealed class NoDeskFiles : IDeskFileStore
{
    public static readonly NoDeskFiles Instance = new();

    public bool IsEnabled => false;

    public Task<StoredFile> StoreAsync(
        byte[] bytes,
        string name,
        string contentType,
        DeskFileReference reference,
        CancellationToken token)
    {
        throw Disabled();
    }

    public Task AttachAsync(string fileId, DeskFileReference reference, CancellationToken token) => throw Disabled();

    public Task DetachAsync(string fileId, DeskFileReference reference, CancellationToken token) => throw Disabled();

    public Task<Uri> LinkAsync(string fileId, int? width, bool download, CancellationToken token) => throw Disabled();

    public Task<byte[]> ReadAsync(string fileId, string sha256, CancellationToken token) => throw Disabled();

    /// <summary>Gets the refusal of a row whose bytes only WoD Files holds, in a run without it.</summary>
    public static AppError Unreachable() =>
        DeskErrors.Unavailable("This file is stored in WoD Files, which this run does not reach.");

    private static AppException Disabled() => Unreachable().ToException();
}
