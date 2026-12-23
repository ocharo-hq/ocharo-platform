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
        var held = await designs.AssetsWithoutFileAsync(ct);
        var checks = new Dictionary<string, MediaCheck>(StringComparer.Ordinal);
        foreach (var hash in hashes)
        {
            // Only an artifact that also has a file is left out of the held ones, so its row is read on its own.
            var isHeld = held.ContainsKey(hash) || await designs.AssetAsync(hash, ct) is not null;
            checks[hash] = isHeld ? MediaCheck.Ok : MediaCheck.Missing;
        }

        return checks;
    }
}
