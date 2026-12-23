using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Application.Catalogue.Products.Queries;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.QueryHandlers;

/// <summary>Handles <see cref="ProductGetAllQuery"/>.</summary>
public sealed class ProductGetAllQueryHandler(ICatalogueRepository repository)
    : IQueryHandler<ProductGetAllQuery, AppResult<IReadOnlyList<ProductSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<ProductSummary>>> HandleAsync(
        ProductGetAllQuery request,
        CancellationToken ct)
    {
        var filter = request.Filter;
        var collections = (await repository.GetCollectionsAsync(ct))
            .Select(record => CatalogueJson.Read<CollectionDocument>(record.Json))
            .ToList();
        IReadOnlyCollection<string>? listed = null;
        if (!string.IsNullOrWhiteSpace(filter.Collection))
        {
            var collection = collections.Find(candidate => candidate.Id == filter.Collection);
            if (collection is null)
            {
                return AppResult<IReadOnlyList<ProductSummary>>.Fail(CatalogueErrors.NotFound("Collection"));
            }

            listed = collection.ProductIds;
        }

        var criteria = new ProductCriteria(
            Given(filter.GarmentType),
            Given(filter.Status),
            listed);
        var query = filter.Query?.Trim();
        var rows = (await repository.GetProductsAsync(criteria, ct))
            .Select(record => (Record: record, Document: CatalogueJson.Read<ProductDocument>(record.Json)))
            .Where(row => string.IsNullOrWhiteSpace(filter.Tag) || row.Document.Tags.Contains(filter.Tag))
            .Where(row => string.IsNullOrEmpty(query) || Matches(row.Document, query))
            .OrderBy(row => row.Record.SortOrder)
            .ThenBy(row => row.Record.GarmentType)
            .ThenBy(row => row.Record.Id, StringComparer.Ordinal)
            .Select(row => ProductProjections.ToSummary(
                row.Document,
                row.Record,
                CollectionIds(collections, row.Record.Id)))
            .ToList();
        return AppResult<IReadOnlyList<ProductSummary>>.Ok(rows);
    }

    private static string? Given(string? filter)
    {
        return string.IsNullOrWhiteSpace(filter) ? null : filter;
    }

    private static List<string> CollectionIds(IReadOnlyList<CollectionDocument> collections, string productId)
    {
        return collections
            .Where(collection => collection.ProductIds.Contains(productId))
            .Select(collection => collection.Id)
            .ToList();
    }

    private static bool Matches(ProductDocument document, string query)
    {
        var copy = CatalogueLocales.All
            .SelectMany(code => new[] { document.Locales.For(code).Name, document.Locales.For(code).Fabric });
        return new[] { document.Id, document.Notes }
            .Concat(copy)
            .Concat(document.Tags)
            .Any(value => value?.Contains(query, StringComparison.OrdinalIgnoreCase) == true);
    }
}
