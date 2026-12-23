using Microsoft.Extensions.Options;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Options;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Extensions;
using OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Stores;
using WoD.Sdk.Beta.Be.Files.References;
using WoD.Sdk.Beta.Be.Files.Store;
using WoD.Sdk.Beta.Be.Files.Uploads;
using WoD.Sdk.Beta.Be.Files.Urls;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;

/// <summary>Stores release artifacts in WoD Files once per SHA-256 and links to them.</summary>
/// <remarks>Artifacts prepared before it are described in <c>engineering/research/files-adoption.md</c> #26.</remarks>
public sealed class FilesReleaseAssetStore(
    IDesignRepository designs,
    IFileUploadsBroker uploads,
    IFileReferencesBroker references,
    FileLinkService links,
    IFileStoreBroker store,
    IOptions<CatalogueOptions> options) : IReleaseAssetStore
{
    /// <inheritdoc />
    public async Task<ReleaseAssetStorage> StoreAsync(IReadOnlyList<ReleaseArtifact> artifacts, CancellationToken ct)
    {
        var files = new List<CatalogueReleaseFileRecord>();
        foreach (var artifact in artifacts.DistinctBy(artifact => artifact.Sha256))
        {
            files.Add(await StoreOneAsync(artifact, ct));
        }

        return new ReleaseAssetStorage([], files);
    }

    /// <inheritdoc />
    public Task<Uri?> LinkAsync(string sha256, CancellationToken ct)
    {
        var spec = new UrlSpec { Lifetime = MediaContent.LinkLifetime, Disposition = FileDisposition.Attachment };
        return LinkAsync(
            sha256,
            spec,
            ct);
    }

    /// <inheritdoc />
    public Task<Uri?> LinkPreviewAsync(string sha256, CancellationToken ct)
    {
        var spec = new UrlSpec { Lifetime = MediaContent.LinkLifetime, Width = options.Value.PreviewSize };
        return LinkAsync(
            sha256,
            spec,
            ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var records = new Dictionary<string, CatalogueReleaseFileRecord?>(StringComparer.Ordinal);
        foreach (var hash in hashes)
        {
            records[hash] = await designs.ReleaseFileAsync(hash, ct);
        }

        var checks = await records.CheckRangeAsync(CheckFileAsync, ct);
        var unfiled = records.Where(record => record.Value is null).Select(record => record.Key).ToArray();
        if (unfiled.Length == 0)
        {
            return checks;
        }

        // An artifact with no file yet is served from the bytes the database holds.
        var held = await designs.HeldAssetsAsync(unfiled, ct);
        return checks.ToDictionary(
            check => check.Key,
            check => held.Contains(check.Key) ? MediaCheck.Ok : check.Value,
            StringComparer.Ordinal);
    }

    private async Task<CatalogueReleaseFileRecord> StoreOneAsync(ReleaseArtifact artifact, CancellationToken ct)
    {
        var known = await designs.ReleaseFileAsync(artifact.Sha256, ct);
        if (known is not null
            && FileId.TryParse(known.FileId, out var knownId)
            && await store.TryKeepAsync(knownId, ct))
        {
            return known;
        }

        FileModel file;
        await using (var content = artifact.OpenRead())
        {
            // The first upload's key still names a lost file, so the bytes go up under a key of their own.
            var spec = new UploadSpec
            {
                Name = artifact.FileName,
                ContentType = artifact.ContentType,
                AppId = CatalogueFiles.AppId,
                IdempotencyKey = known is null
                    ? $"{CatalogueFiles.ReleaseReference}:{artifact.Sha256}"
                    : $"{CatalogueFiles.ReleaseReference}:{artifact.Sha256}:{known.FileId}",
            };
            file = FilesMediaStore.Unwrap(await uploads.UploadAsync(
                content,
                spec,
                ct));
        }

        FilesMediaStore.Unwrap(await references.AttachAsync(
            file.Id,
            new FileReference(CatalogueFiles.ReleaseReference, artifact.Sha256),
            ct));
        return new CatalogueReleaseFileRecord
        {
            Sha256 = artifact.Sha256,
            ContentType = artifact.ContentType,
            FileId = file.Id.ToString(),
        };
    }

    private async Task<Uri?> LinkAsync(
        string sha256,
        UrlSpec spec,
        CancellationToken ct)
    {
        if (await designs.ReleaseFileAsync(sha256, ct) is not { } record || !FileId.TryParse(record.FileId, out var id))
        {
            return null;
        }

        return await links.LinkAsync(
            id,
            spec,
            ct);
    }

    private async Task<MediaCheck> CheckFileAsync(CatalogueReleaseFileRecord record, CancellationToken ct)
    {
        if (!FileId.TryParse(record.FileId, out var id))
        {
            return MediaCheck.Missing;
        }

        return await store.CheckAsync(
            id,
            record.Sha256,
            ct);
    }
}
