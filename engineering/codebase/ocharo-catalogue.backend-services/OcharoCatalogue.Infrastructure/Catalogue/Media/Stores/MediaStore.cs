using System.Security.Cryptography;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Extensions;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Validators;
using WoD.Sdk.Beta.Be.Storage.Core;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;

/// <summary>Stores originals once per SHA-256, each with a WebP preview, in the local blob folder.</summary>
/// <remarks>Its use beside WoD Files is described in <c>engineering/research/files-adoption.md</c> #24.</remarks>
public sealed class MediaStore(
    ICatalogueRepository repository,
    IBlobRepository blobs,
    IOptions<CatalogueOptions> options,
    TimeProvider timeProvider) : IMediaStore
{
    /// <inheritdoc />
    public async Task<MediaBlobRecord> StoreAsync(byte[] bytes, CancellationToken ct)
    {
        var (contentType, width, height) = MediaBytes.Check(bytes, options.Value.MaximumImageBytes);
        var sha = Convert.ToHexStringLower(SHA256.HashData(bytes));
        var existing = await repository.FindMediaAsync(sha, ct);
        if (existing is not null)
        {
            return existing;
        }

        var path = $"media/{sha[..2]}/{sha}";
        await using (var input = new MemoryStream(bytes, false))
        {
            await blobs.SaveAsync(
                path,
                input,
                contentType,
                ct);
        }

        string? previewPath = null;
        if (MediaPreview.Render(bytes, options.Value.PreviewSize) is { } preview)
        {
            previewPath = $"previews/{sha[..2]}/{sha}.webp";
            await using var previewStream = new MemoryStream(preview, false);
            await blobs.SaveAsync(
                previewPath,
                previewStream,
                MediaPreview.ContentType,
                ct);
        }

        var record = new MediaBlobRecord
        {
            Sha256 = sha,
            ContentType = contentType,
            ByteLength = bytes.LongLength,
            BlobPath = path,
            PreviewPath = previewPath,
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

        return await OpenLocalAsync(
            record,
            preview,
            ct);
    }

    /// <inheritdoc />
    public async Task<MediaFile?> ReadAsync(string sha256, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256) || await repository.FindMediaAsync(sha256, ct) is not { } record)
        {
            return null;
        }

        return await ReadLocalAsync(record, ct);
    }

    /// <inheritdoc />
    public async Task<MediaCheck> CheckAsync(string sha256, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(sha256))
        {
            return MediaCheck.Missing;
        }

        var record = await repository.FindMediaAsync(sha256, ct);
        if (record is null)
        {
            return MediaCheck.Missing;
        }

        return await CheckLocalAsync(record, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var records = await FindRangeAsync(hashes, ct);
        return await records.CheckRangeAsync(CheckLocalAsync, ct);
    }

    /// <summary>Finds the rows of several stored files by SHA-256; an unknown file has none.</summary>
    /// <param name="hashes">The SHA-256 of each file.</param>
    /// <param name="ct">The token that cancels the read.</param>
    internal async Task<IReadOnlyDictionary<string, MediaBlobRecord?>> FindRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var records = (await repository.GetMediaAsync(hashes, ct))
            .ToDictionary(record => record.Sha256, StringComparer.Ordinal);
        return hashes
            .Distinct(StringComparer.Ordinal)
            .ToDictionary(
                hash => hash,
                hash => records.GetValueOrDefault(hash),
                StringComparer.Ordinal);
    }

    /// <summary>Opens a stored file's original bytes from the local blob folder; none once they are gone.</summary>
    /// <param name="record">The stored file.</param>
    /// <param name="ct">The token that cancels the read.</param>
    internal async Task<MediaFile?> ReadLocalAsync(MediaBlobRecord record, CancellationToken ct)
    {
        var opened = await OpenLocalAsync(
            record,
            false,
            ct);
        return opened?.Content is { } stream
            ? new MediaFile(
                record.Sha256,
                record.ContentType,
                record.ByteLength,
                stream)
            : null;
    }

    /// <summary>Hashes a stored file's local bytes against its SHA-256.</summary>
    /// <param name="record">The stored file.</param>
    /// <param name="ct">The token that cancels the read.</param>
    internal async Task<MediaCheck> CheckLocalAsync(MediaBlobRecord record, CancellationToken ct)
    {
        try
        {
            var opened = await OpenLocalAsync(
                record,
                false,
                ct);
            if (opened?.Content is not { } stream)
            {
                return MediaCheck.Missing;
            }

            await using (stream)
            {
                var hash = Convert.ToHexStringLower(await SHA256.HashDataAsync(stream, ct));
                return hash == record.Sha256 ? MediaCheck.Ok : MediaCheck.Corrupt;
            }
        }
        catch (IOException)
        {
            return MediaCheck.Unavailable;
        }
    }

    /// <summary>Opens a stored file's bytes from the local blob folder; none once they are gone from it.</summary>
    /// <param name="record">The stored file.</param>
    /// <param name="preview">Whether the web preview is wanted rather than the original.</param>
    /// <param name="ct">The token that cancels the read.</param>
    internal async Task<MediaContent?> OpenLocalAsync(
        MediaBlobRecord record,
        bool preview,
        CancellationToken ct)
    {
        if (string.IsNullOrEmpty(record.BlobPath))
        {
            return null;
        }

        var fromPreview = preview && record.PreviewPath is not null;
        var stream = await blobs.OpenReadAsync(fromPreview ? record.PreviewPath! : record.BlobPath, ct);
        if (stream is null)
        {
            return null;
        }

        return new MediaContent(
            record,
            fromPreview ? MediaPreview.ContentType : record.ContentType,
            null,
            stream);
    }
}
