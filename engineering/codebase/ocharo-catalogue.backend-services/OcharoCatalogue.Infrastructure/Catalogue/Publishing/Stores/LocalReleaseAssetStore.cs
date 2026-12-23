using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;

/// <summary>Stores release artifacts in the database, for a run with <c>Files:BaseUrl</c> unset.</summary>
public sealed class LocalReleaseAssetStore(IDesignRepository designs) : IReleaseAssetStore
{
    /// <inheritdoc />
    public Task<ReleaseAssetStorage> StoreAsync(IReadOnlyList<ReleaseArtifact> artifacts, CancellationToken ct)
    {
        return Task.FromResult(new ReleaseAssetStorage(artifacts, []));
    }

    /// <inheritdoc />
    public Task<Uri?> LinkAsync(string sha256, CancellationToken ct)
    {
        return Task.FromResult<Uri?>(null);
    }

    /// <inheritdoc />
    public Task<Uri?> LinkPreviewAsync(string sha256, CancellationToken ct)
    {
        return Task.FromResult<Uri?>(null);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<string, MediaCheck>> CheckRangeAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var held = await designs.HeldAssetsAsync(hashes, ct);
        return hashes.Distinct(StringComparer.Ordinal).ToDictionary(
            hash => hash,
            hash => held.Contains(hash) ? MediaCheck.Ok : MediaCheck.Missing,
            StringComparer.Ordinal);
    }
}
