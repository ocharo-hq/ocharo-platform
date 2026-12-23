using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;

/// <summary>Provides a release's PDFs, page images and page previews; the caller decides who may read them.</summary>
public sealed class ReleaseAssetService(
    IDesignRepository designs,
    IReleaseAssetStore releaseAssets,
    PagePreviewStore previews)
{
    /// <summary>Opens the artifact <paramref name="asset"/> of a release, or a page image's web preview.</summary>
    /// <param name="release">The prepared release.</param>
    /// <param name="asset">The artifact's name, such as <c>catalogue.pdf</c>.</param>
    /// <param name="isPreview">Whether a page image's web preview is wanted rather than the artifact.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<AppResult<ReleaseAssetDelivery>> OpenAsync(
        CataloguePreparedRelease release,
        string asset,
        bool isPreview,
        CancellationToken ct)
    {
        ReleaseAssetDelivery? delivery = null;
        if (release.Assets.TryGetValue(asset, out var hash) && (!isPreview || Path.GetExtension(asset) == ".png"))
        {
            var name = ReleaseDownloadNames.For(release, asset);
            delivery = isPreview
                ? await PreviewAsync(
                    name,
                    hash,
                    ct)
                : await OriginalAsync(
                    name,
                    hash,
                    ct);
        }

        return delivery is null
            ? AppResult<ReleaseAssetDelivery>.Fail(CatalogueErrors.NotFound("Catalogue artifact"))
            : AppResult<ReleaseAssetDelivery>.Ok(delivery);
    }

    private async Task<ReleaseAssetDelivery?> OriginalAsync(
        string name,
        string hash,
        CancellationToken ct)
    {
        if (await releaseAssets.LinkAsync(hash, ct) is { } link)
        {
            return new ReleaseAssetDelivery(
                name,
                hash,
                Path.GetExtension(name) == ".pdf" ? "application/pdf" : "image/png",
                null,
                link);
        }

        var stored = await designs.OpenAssetAsync(hash, ct);
        return stored is null
            ? null
            : new ReleaseAssetDelivery(
                name,
                stored.Sha256,
                stored.ContentType,
                stored.Content,
                null);
    }

    private async Task<ReleaseAssetDelivery?> PreviewAsync(
        string name,
        string hash,
        CancellationToken ct)
    {
        // Files makes its own previews; a page image the database holds gets one here.
        var link = await releaseAssets.LinkPreviewAsync(hash, ct);
        var preview = link is null
            ? await previews.OpenAsync(
                hash,
                token => ReadPageAsync(hash, token),
                ct)
            : null;
        return link is null && preview is null
            ? null
            : new ReleaseAssetDelivery(
                Path.ChangeExtension(name, ".webp"),
                hash,
                MediaPreview.ContentType,
                preview,
                link);
    }

    // Whole, for the decoder; the preview store lets few pages in at once.
    private async Task<byte[]?> ReadPageAsync(string hash, CancellationToken ct)
    {
        if (await designs.OpenAssetAsync(hash, ct) is not { } stored)
        {
            return null;
        }

        await using var content = stored.Content;
        var bytes = new byte[content.Length];
        await content.ReadExactlyAsync(bytes, ct);
        return bytes;
    }
}
