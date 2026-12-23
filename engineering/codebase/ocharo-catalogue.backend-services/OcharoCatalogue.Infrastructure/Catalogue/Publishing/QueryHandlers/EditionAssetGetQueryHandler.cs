using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;

/// <summary>Handles <see cref="EditionAssetGetQuery"/>.</summary>
public sealed class EditionAssetGetQueryHandler(
    IDesignRepository designs,
    IReleaseAssetStore releaseAssets,
    PagePreviewStore previews)
    : IQueryHandler<EditionAssetGetQuery, AppResult<CataloguePublicAsset>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CataloguePublicAsset>> HandleAsync(
        EditionAssetGetQuery request,
        CancellationToken ct)
    {
        if (await ReadReleaseAsync(request, ct) is not { } record)
        {
            return AppResult<CataloguePublicAsset>.Fail(CatalogueErrors.NotFound("Published catalogue"));
        }

        var release = CatalogueJson.Read<CataloguePreparedRelease>(record.Json);
        var isImage = Path.GetExtension(request.Asset) == ".png";
        if (!release.Assets.TryGetValue(request.Asset, out var hash) || (request.IsPreview && !isImage))
        {
            return AppResult<CataloguePublicAsset>.Fail(CatalogueErrors.NotFound("Catalogue artifact"));
        }

        var asset = request.IsPreview
            ? await PreviewAsync(
                release,
                request.Asset,
                hash,
                ct)
            : await OriginalAsync(
                release,
                request.Asset,
                hash,
                ct);
        return asset is null
            ? AppResult<CataloguePublicAsset>.Fail(CatalogueErrors.NotFound("Catalogue artifact"))
            : AppResult<CataloguePublicAsset>.Ok(asset);
    }

    private async Task<CatalogueReleaseRecord?> ReadReleaseAsync(EditionAssetGetQuery request, CancellationToken ct)
    {
        // An unknown language names no edition, and one holding a NUL is text PostgreSQL refuses.
        return CatalogueLocales.Supported(request.Locale)
            ? await designs.PublishedAsync(
                request.Slug,
                request.Locale,
                request.ReleaseId,
                ct)
            : null;
    }

    private async Task<CataloguePublicAsset?> OriginalAsync(
        CataloguePreparedRelease release,
        string asset,
        string hash,
        CancellationToken ct)
    {
        var name = ReleaseDownloadNames.For(release, asset);
        if (await releaseAssets.LinkAsync(hash, ct) is { } link)
        {
            var contentType = Path.GetExtension(asset) == ".pdf" ? "application/pdf" : "image/png";
            return new CataloguePublicAsset(
                name,
                hash,
                contentType,
                null,
                link);
        }

        var stored = await designs.AssetAsync(hash, ct);
        return stored is null
            ? null
            : new CataloguePublicAsset(
                name,
                stored.Sha256,
                stored.ContentType,
                stored.Bytes);
    }

    private async Task<CataloguePublicAsset?> PreviewAsync(
        CataloguePreparedRelease release,
        string asset,
        string hash,
        CancellationToken ct)
    {
        var name = Path.ChangeExtension(ReleaseDownloadNames.For(release, asset), ".webp");
        if (await releaseAssets.LinkPreviewAsync(hash, ct) is { } link)
        {
            return new CataloguePublicAsset(
                name,
                hash,
                MediaPreview.ContentType,
                null,
                link);
        }

        // Files makes its own previews; a page image the database holds gets one here.
        var preview = await previews.GetAsync(
            hash,
            async token => (await designs.AssetAsync(hash, token))?.Bytes,
            ct);
        return preview is null
            ? null
            : new CataloguePublicAsset(
                name,
                hash,
                MediaPreview.ContentType,
                preview);
    }
}
