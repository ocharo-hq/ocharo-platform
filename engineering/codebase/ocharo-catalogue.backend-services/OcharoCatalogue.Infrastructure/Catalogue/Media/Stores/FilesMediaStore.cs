using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Extensions;
using OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Validators;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Uploads;
using WoD.Sdk.Beta.Be.Files.Urls;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;

/// <summary>Stores originals in WoD Files once per SHA-256 and links to them; Files makes the WebP previews.</summary>
/// <remarks>Files stored before it are described in <c>engineering/research/files-adoption.md</c> #24.</remarks>
public sealed class FilesMediaStore(
    ICatalogueRepository repository,
    IFileUploadsBroker uploads,
    IFileReferencesBroker references,
    FileLinkService links,
    IFileStoreBroker store,
    MediaStore local,
    IOptions<CatalogueOptions> options,
    TimeProvider timeProvider) : IMediaStore
{
    /// <inheritdoc />
    public async Task<MediaBlobRecord> StoreAsync(byte[] bytes, CancellationToken ct)
    {
        var (contentType, width, height) = MediaBytes.Check(bytes, options.Value.MaximumImageBytes);
        var sha = Convert.ToHexStringLower(SHA256.HashData(bytes));
        var existing = await repository.FindMediaAsync(sha, ct);
        string? lost = null;
        if (existing is { FileId: not null } && FileId.TryParse(existing.FileId, out var known))
        {
            if (await store.TryKeepAsync(known, ct))
            {
                return existing;
            }

            // The first upload's key still names the lost file, so the bytes go up under a key of their own.
            lost = existing.FileId;
        }

        FileModel file;
        await using (var content = new MemoryStream(bytes, false))
        {
            var spec = new UploadSpec
            {
                Name = $"{sha[..16]}.{MediaBytes.Extension(contentType)}",
                ContentType = contentType,
                AppId = CatalogueFiles.AppId,
                IdempotencyKey = lost is null
                    ? $"{CatalogueFiles.MediaReference}:{sha}"
                    : $"{CatalogueFiles.MediaReference}:{sha}:{lost}",
            };
            file = Unwrap(await uploads.UploadAsync(
                content,
                spec,
                ct));
        }

        Unwrap(await references.AttachAsync(
            file.Id,
            new FileReference(CatalogueFiles.MediaReference, sha),
            ct));

        if (existing is not null)
        {
            await repository.SetMediaFileAsync(
                sha,
                file.Id.ToString(),
                ct);
            existing.FileId = file.Id.ToString();
            return existing;
        }

        var record = new MediaBlobRecord
        {
            Sha256 = sha,
            ContentType = contentType,
            ByteLength = bytes.LongLength,
            FileId = file.Id.ToString(),
            Width = width,
            Height = height,
            StoredAt = timeProvider.GetUtcNow(),
        };
        await repository.AddMediaIfAbsentAsync(record, ct);
        return record;
    }

    /// <inheritdoc />
    public async Task<MediaContent?> OpenAsync(
        string sha256,
        bool preview,
        CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256))
        {
            return null;
        }

        var record = await repository.FindMediaAsync(sha256, ct);
        if (record is null)
        {
            return null;
        }

        if (record.FileId is null || !FileId.TryParse(record.FileId, out var id))
        {
            return await local.OpenLocalAsync(
                record,
                preview,
                ct);
        }

        var spec = new UrlSpec
        {
            Lifetime = MediaContent.LinkLifetime,
            Width = preview ? options.Value.PreviewSize : null,
        };
        var location = await links.LinkAsync(
            id,
            spec,
            ct);
        return new MediaContent(
            record,
            preview ? MediaPreview.ContentType : record.ContentType,
            location,
            null);
    }

    /// <inheritdoc />
    public async Task<MediaFile?> ReadAsync(string sha256, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256) || await repository.FindMediaAsync(sha256, ct) is not { } record)
        {
            return null;
        }

        if (record.FileId is null || !FileId.TryParse(record.FileId, out var id))
        {
            return await local.ReadLocalAsync(record, ct);
        }

        var opened = Unwrap(await store.OpenReadAsync(
            id,
            null,
            ct));
        return new MediaFile(
            record.Sha256,
            record.ContentType,
            new FileContentStream(
                store,
                id,
                opened.Content,
                opened.TotalLength));
    }

    /// <inheritdoc />
    public async Task<MediaCheck> CheckAsync(string sha256, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256))
        {
            return MediaCheck.Missing;
        }

        var record = await repository.FindMediaAsync(sha256, ct);
        return record is null ? MediaCheck.Missing : await CheckRecordAsync(record, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var records = await local.FindRangeAsync(hashes, ct);
        return await records.CheckRangeAsync(CheckRecordAsync, ct);
    }

    /// <summary>
    /// Returns a Files call's value, or refuses the Catalogue request with the error its failure maps to.
    /// </summary>
    /// <typeparam name="T">The call's value type.</typeparam>
    /// <param name="result">The Files call's result.</param>
    internal static T Unwrap<T>(Result<T> result) where T : notnull
    {
        return result.Match(value => value, error => throw Refusal(error));
    }

    /// <summary>Refuses the Catalogue request when a Files call without a value failed.</summary>
    /// <param name="result">The Files call's result.</param>
    internal static void Unwrap(Result result)
    {
        result.Match(() => true, error => throw Refusal(error));
    }

    /// <summary>
    /// Maps a Files failure to the catalogue error the request fails with, as an exception for the mediator.
    /// </summary>
    /// <param name="error">The Files failure.</param>
    internal static AppException Refusal(AppError error)
    {
        var refusal = error.Type switch
        {
            AppErrorType.Validation => CatalogueErrors.Invalid(error.Message),
            _ when error.IsFileMissing() => CatalogueErrors.Missing("The file is gone from WoD Files."),
            AppErrorType.ExternalUnavailable => CatalogueErrors.FilesUnavailable(
                "WoD Files is unavailable; try again shortly."),
            _ => CatalogueErrors.FilesRefused($"WoD Files refused the call: {error.Message}"),
        };
        return refusal.ToException();
    }

    private async Task<MediaCheck> CheckRecordAsync(MediaBlobRecord record, CancellationToken ct)
    {
        if (record.FileId is null || !FileId.TryParse(record.FileId, out var id))
        {
            return await local.CheckLocalAsync(record, ct);
        }

        return await store.CheckAsync(
            id,
            record.Sha256,
            ct);
    }
}
