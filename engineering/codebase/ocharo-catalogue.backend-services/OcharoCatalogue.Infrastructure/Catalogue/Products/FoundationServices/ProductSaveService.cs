using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;

/// <summary>Provides the saves of product documents, each as a new revision with its history line.</summary>
public sealed class ProductSaveService(ICatalogueRepository repository, TimeProvider timeProvider)
{
    /// <summary>Saves <paramref name="document"/> as a new product; a taken id is a conflict.</summary>
    /// <param name="document">The product document.</param>
    /// <param name="summary">The history line of the first revision.</param>
    /// <param name="ct">The token that cancels the write.</param>
    public Task<ProductRecord> CreateAsync(
        ProductDocument document,
        string summary,
        CancellationToken ct)
    {
        var now = timeProvider.GetUtcNow();
        var record = ProductProjections.ToRecord(
            document,
            1,
            now,
            now);
        return repository.InsertProductAsync(
            record,
            summary,
            ct);
    }

    /// <summary>Saves <paramref name="document"/> over a stored product; a stale revision is a conflict.</summary>
    /// <param name="stored">The product row the document was made from.</param>
    /// <param name="document">The new document.</param>
    /// <param name="expectedRevision">The revision the caller edited.</param>
    /// <param name="summary">The history line of the new revision.</param>
    /// <param name="ct">The token that cancels the write.</param>
    public Task<ProductRecord> UpdateAsync(
        ProductRecord stored,
        ProductDocument document,
        int expectedRevision,
        string summary,
        CancellationToken ct)
    {
        var record = ProductProjections.ToRecord(
            document,
            expectedRevision + 1,
            stored.CreatedAt,
            timeProvider.GetUtcNow());
        return repository.UpdateProductAsync(
            record,
            expectedRevision,
            summary,
            ct);
    }

    /// <summary>Updates the products <paramref name="decide"/> gives a new document, all of them or none.</summary>
    /// <remarks>A product saved elsewhere meanwhile stops the whole write, so a retry never applies twice.</remarks>
    /// <param name="ids">The product ids.</param>
    /// <param name="decide">Decides what one product becomes.</param>
    /// <param name="ct">The token that cancels the update.</param>
    /// <returns>How many products were updated, and each refused one with its reason.</returns>
    public async Task<BulkResult> UpdateRangeAsync(
        IReadOnlyList<string> ids,
        Func<ProductDocument, ProductBulkDecision> decide,
        CancellationToken ct)
    {
        if (ids.Any(string.IsNullOrWhiteSpace))
        {
            throw CatalogueErrors.Invalid("A product id is empty.").ToException();
        }

        var wanted = ids.Distinct(StringComparer.Ordinal).ToArray();
        var stored = (await repository.GetProductsAsync(new ProductCriteria(Ids: wanted), ct))
            .ToDictionary(record => record.Id, StringComparer.Ordinal);
        var now = timeProvider.GetUtcNow();
        var updates = new List<ProductUpdate>();
        var skipped = new List<string>();
        foreach (var id in wanted)
        {
            if (!stored.TryGetValue(id, out var record))
            {
                skipped.Add($"{id}: not found");
                continue;
            }

            var decision = decide(CatalogueJson.Read<ProductDocument>(record.Json));
            if (decision.Refusal is { } refusal)
            {
                skipped.Add($"{id}: {refusal}");
            }

            if (decision.Document is { } document)
            {
                var next = ProductProjections.ToRecord(
                    document,
                    record.Revision + 1,
                    record.CreatedAt,
                    now);
                updates.Add(new ProductUpdate(
                    next,
                    record.Revision,
                    decision.Summary));
            }
        }

        var conflicting = await repository.UpdateProductRangeAsync(updates, ct);
        if (conflicting.Count == 0)
        {
            return new BulkResult(updates.Count, skipped);
        }

        skipped.AddRange(conflicting.Select(id => $"{id}: saved elsewhere meanwhile, so no product was changed"));
        return new BulkResult(0, skipped);
    }
}
