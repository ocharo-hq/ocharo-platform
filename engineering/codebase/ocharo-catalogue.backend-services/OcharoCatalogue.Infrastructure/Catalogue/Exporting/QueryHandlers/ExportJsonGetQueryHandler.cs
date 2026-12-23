using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Exporting.Queries;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Exporting.QueryHandlers;

/// <summary>Handles <see cref="ExportJsonGetQuery"/>.</summary>
public sealed partial class ExportJsonGetQueryHandler(
    ICatalogueRepository repository,
    IDesignRepository designs,
    IProductReleaseRepository productReleases,
    CatalogueSettingsService settings,
    TimeProvider timeProvider) : IQueryHandler<ExportJsonGetQuery, AppResult<Stream>>
{
    private const int BufferBytes = 64 * 1024;

    /// <inheritdoc />
    public async ValueTask<AppResult<Stream>> HandleAsync(ExportJsonGetQuery request, CancellationToken ct)
    {
        var products = (await repository.GetProductsAsync(ct))
            .OrderBy(record => record.Id, StringComparer.Ordinal)
            .ToList();
        var collections = (await repository.GetCollectionsAsync(ct))
            .Select(collection => CatalogueJson.Read<CollectionDocument>(collection.Json));
        var saved = (await designs.ListAsync(true, ct)).OrderBy(design => design.CreatedAtUtc).ToList();
        var prepared = (await designs.ReleaseRecordsAsync(saved.Select(design => design.Id).ToArray(), ct))
            .ToLookup(release => release.DesignId);
        var releases = saved.SelectMany(design => prepared[design.Id]).ToList();
        var current = await designs.PublishedReleaseIdsAsync(ct);
        var documents = products.Select(record => record.Json)
            .Concat(saved.Select(design => design.Json))
            .Concat(releases.Select(release => release.Json));
        var bundle = new
        {
            format = "ocharo-catalogue/2",
            exportedAt = timeProvider.GetUtcNow(),
            settings = await settings.GetAsync(ct),
            products = products.Select(record => new
            {
                revision = record.Revision,
                updatedAt = record.UpdatedAt,
                document = CatalogueJson.Read<ProductDocument>(record.Json),
            }),
            collections,
            designs = saved.Select(design => new
            {
                id = design.Id,
                title = design.Title,
                slug = design.Slug,
                locale = design.Locale,
                revision = design.Revision,
                isArchived = design.Archived,
                createdAt = design.CreatedAtUtc,
                updatedAt = design.UpdatedAtUtc,
                document = CatalogueJson.Read<JsonElement>(design.Json),
            }),
            releases = releases.Select(release => new
            {
                id = release.Id,
                designId = release.DesignId,
                designRevision = release.DesignRevision,
                slug = release.Slug,
                locale = release.Locale,
                isCurrent = current.Contains(release.Id),
                createdAt = release.CreatedAtUtc,
                publishedAt = release.PublishedAtUtc,
                firstPublishedAt = release.FirstPublishedAtUtc,
                withdrawnAt = release.WithdrawnAtUtc,
                fingerprint = release.Fingerprint,
                productIds = CatalogueJson.Read<JsonElement>(release.ProductIdsJson),
                document = CatalogueJson.Read<JsonElement>(release.Json),
            }),
            productReleases = ProductReleasesAsync(await productReleases.GetAllAsync(ct), ct),
            media = (await MediaAsync(documents, ct)).Select(media => new
            {
                sha256 = media.Sha256,
                contentType = media.ContentType,
                byteLength = media.ByteLength,
                width = media.Width,
                height = media.Height,
                fileId = media.FileId,
                storedAt = media.StoredAt,
                url = CatalogueUrls.Media(media.Sha256),
            }),
        };
        return AppResult<Stream>.Ok(await WriteAsync(bundle, ct));
    }

    // On disk and one release at a time, so a long history never stands in memory whole.
    private static async Task<Stream> WriteAsync<T>(T bundle, CancellationToken ct)
    {
        var file = new FileStream(
            Path.Combine(Path.GetTempPath(), $"ocharo-catalogue-{Guid.NewGuid():N}.json"),
            FileMode.CreateNew,
            FileAccess.ReadWrite,
            FileShare.None,
            BufferBytes,
            FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        try
        {
            await JsonSerializer.SerializeAsync(
                file,
                bundle,
                CatalogueJson.Indented,
                ct);
            file.Position = 0;
            return file;
        }
        catch
        {
            await file.DisposeAsync();
            throw;
        }
    }

    private async IAsyncEnumerable<object> ProductReleasesAsync(
        IReadOnlyList<ProductReleaseSummary> releases,
        [EnumeratorCancellation] CancellationToken ct)
    {
        foreach (var release in releases)
        {
            yield return new
            {
                id = release.Id,
                revision = release.Revision,
                note = release.Note,
                productCount = release.ProductCount,
                collectionCount = release.CollectionCount,
                isLive = release.IsLive,
                isMadeBySystem = release.IsMadeBySystem,
                sourceReleaseId = release.SourceReleaseId,
                publishedAt = release.PublishedAtUtc,
                publishedBy = release.PublishedBy,
                withdrawnAt = release.WithdrawnAtUtc,
                withdrawnBy = release.WithdrawnBy,
                withdrawalReason = release.WithdrawalReason,
                document = await productReleases.FindSnapshotAsync(release.Id, ct),
            };
        }
    }

    // Every stored image the exported documents name, wherever they name it: a product, a page or a release.
    private async Task<IReadOnlyList<MediaBlobRecord>> MediaAsync(IEnumerable<string> documents, CancellationToken ct)
    {
        var named = documents
            .SelectMany(document => Hash().Matches(document))
            .Select(match => match.Value)
            .Concat(await productReleases.GetImageHashesAsync(ct))
            .ToHashSet(StringComparer.Ordinal);
        return (await repository.GetMediaAsync(named, ct))
            .OrderBy(media => media.Sha256, StringComparer.Ordinal)
            .ToList();
    }

    [GeneratedRegex("(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])")]
    private static partial Regex Hash();
}
