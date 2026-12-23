using System.Text.Json;
using System.Text.RegularExpressions;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Exporting.Queries;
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
    CatalogueSettingsService settings,
    TimeProvider timeProvider) : IQueryHandler<ExportJsonGetQuery, AppResult<byte[]>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<byte[]>> HandleAsync(ExportJsonGetQuery request, CancellationToken ct)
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
                withdrawnAt = release.WithdrawnAtUtc,
                fingerprint = release.Fingerprint,
                productIds = CatalogueJson.Read<JsonElement>(release.ProductIdsJson),
                document = CatalogueJson.Read<JsonElement>(release.Json),
            }),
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
        return AppResult<byte[]>.Ok(JsonSerializer.SerializeToUtf8Bytes(bundle, CatalogueJson.Indented));
    }

    // Every stored image the exported documents name, wherever they name it: a product, a page or a release.
    private async Task<IReadOnlyList<MediaBlobRecord>> MediaAsync(IEnumerable<string> documents, CancellationToken ct)
    {
        var named = documents
            .SelectMany(document => Hash().Matches(document))
            .Select(match => match.Value)
            .ToHashSet(StringComparer.Ordinal);
        return (await repository.GetMediaAsync(named, ct))
            .OrderBy(media => media.Sha256, StringComparer.Ordinal)
            .ToList();
    }

    [GeneratedRegex("(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])")]
    private static partial Regex Hash();
}
