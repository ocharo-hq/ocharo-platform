using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

/// <summary>Decides how the next product release differs from the live one, and what leaves the public site.</summary>
public static class ProductReleaseComparison
{
    /// <summary>The field that reads differently when products or collections only changed places.</summary>
    public const string OrderField = "order";

    /// <summary>Compares what the feed serves with what it would serve.</summary>
    /// <param name="live">What the live release holds; null when none is live.</param>
    /// <param name="next">What the next release would hold.</param>
    public static ProductReleaseDifference Compare(ProductReleaseSnapshot? live, ProductReleaseSnapshot next)
    {
        // Nothing is public yet, so a publish shows something only once it has a product.
        if (live is null)
        {
            var nothing = new ProductReleaseItemChanges([], [], []);
            return next.Products.Count == 0
                ? new ProductReleaseDifference(
                    nothing,
                    nothing,
                    [],
                    [])
                : new ProductReleaseDifference(
                    new ProductReleaseItemChanges(next.Products.Select(Added).ToArray(), [], []),
                    new ProductReleaseItemChanges(next.Collections.Select(Whole).ToArray(), [], []),
                    [],
                    []);
        }

        var products = Items(
            live.Products,
            next.Products,
            product => product.Id,
            Added,
            Removed,
            Changed);
        var collections = Items(
            live.Collections,
            next.Collections,
            collection => collection.Id,
            Whole,
            Whole,
            Changed);
        return new ProductReleaseDifference(
            products,
            collections,
            FeedFields(live, next),
            Removals(
                live,
                next,
                products,
                collections));
    }

    private static ProductReleaseItemChanges Items<T>(
        IReadOnlyList<T> live,
        IReadOnlyList<T> next,
        Func<T, string> id,
        Func<T, ProductReleaseChange> added,
        Func<T, ProductReleaseChange> removed,
        Func<T, T, ProductReleaseChange?> changed)
    {
        var before = live.ToDictionary(id, StringComparer.Ordinal);
        var after = next.Select(id).ToHashSet(StringComparer.Ordinal);
        return new ProductReleaseItemChanges(
            next.Where(item => !before.ContainsKey(id(item))).Select(added).ToArray(),
            next.Where(item => before.ContainsKey(id(item)))
                .Select(item => changed(before[id(item)], item))
                .OfType<ProductReleaseChange>()
                .ToArray(),
            live.Where(item => !after.Contains(id(item))).Select(removed).ToArray());
    }

    private static ProductReleaseChange Added(ReleasedProduct product)
    {
        return new ProductReleaseChange(
            product.Id,
            Name(product),
            ReleasedProductMapper.PublicLocales(product),
            [],
            []);
    }

    private static ProductReleaseChange Removed(ReleasedProduct product)
    {
        return new ProductReleaseChange(
            product.Id,
            Name(product),
            [],
            ReleasedProductMapper.PublicLocales(product),
            []);
    }

    private static ProductReleaseChange Whole(ReleasedCollection collection)
    {
        return new ProductReleaseChange(
            collection.Id,
            collection.Names.Uz,
            [],
            [],
            []);
    }

    private static ProductReleaseChange? Changed(ReleasedProduct live, ReleasedProduct next)
    {
        var (before, after) = (ReleasedProductMapper.PublicLocales(live), ReleasedProductMapper.PublicLocales(next));
        var both = before.Intersect(after, StringComparer.Ordinal).ToArray();
        var fields = Fields(
            ("garmentType", live.GarmentType, next.GarmentType),
            ("variantCode", live.VariantCode, next.VariantCode),
            ("copy", both.Select(live.Locales.For), both.Select(next.Locales.For)),
            ("sizes", live.Sizes, next.Sizes),
            ("pricing", live.Pricing, next.Pricing),
            ("images", live.Images, next.Images),
            ("tags", live.Tags, next.Tags),
            ("availability",
                new { live.Availability, live.AvailableSizes },
                new { next.Availability, next.AvailableSizes }));
        var change = new ProductReleaseChange(
            next.Id,
            Name(next),
            after.Except(before, StringComparer.Ordinal).ToArray(),
            before.Except(after, StringComparer.Ordinal).ToArray(),
            fields);
        return change.AddedLocales.Count + change.RemovedLocales.Count + fields.Count == 0 ? null : change;
    }

    private static ProductReleaseChange? Changed(ReleasedCollection live, ReleasedCollection next)
    {
        var fields = Fields(
            ("names", live.Names, next.Names),
            ("description", live.Description, next.Description),
            ("productIds", live.ProductIds, next.ProductIds));
        return fields.Count == 0 ? null : Whole(next) with { Fields = fields };
    }

    private static IReadOnlyList<string> FeedFields(ProductReleaseSnapshot live, ProductReleaseSnapshot next)
    {
        return Fields(
            ("brand", live.Brand, next.Brand),
            ("currency", live.Currency, next.Currency),
            ("priceNote", live.PriceNote, next.PriceNote),
            ("garmentTypes", live.GarmentTypes, next.GarmentTypes),
            (OrderField, Order(live, next), Order(next, live)));
    }

    // The places of what both show; an item added or removed moves the others without changing their order.
    private static string[][] Order(ProductReleaseSnapshot one, ProductReleaseSnapshot other)
    {
        return
        [
            one.Products.Select(product => product.Id)
                .Intersect(other.Products.Select(product => product.Id), StringComparer.Ordinal)
                .ToArray(),
            one.Collections.Select(collection => collection.Id)
                .Intersect(other.Collections.Select(collection => collection.Id), StringComparer.Ordinal)
                .ToArray(),
        ];
    }

    // Compared as stored text, the form both sides have been written and read in.
    private static IReadOnlyList<string> Fields(params (string Name, object? Live, object? Next)[] fields)
    {
        return fields
            .Where(field => CatalogueJson.Write(field.Live) != CatalogueJson.Write(field.Next))
            .Select(field => field.Name)
            .ToArray();
    }

    private static IReadOnlyList<string> Removals(
        ProductReleaseSnapshot live,
        ProductReleaseSnapshot next,
        ProductReleaseItemChanges products,
        ProductReleaseItemChanges collections)
    {
        // A whole language gone is named first; a list of products alone does not say a site went dark.
        string[] whole = live.Products.Count > 0 && next.Products.Count == 0
            ? ["every product"]
            : CatalogueLocales.All
                .Where(code => live.Products.Any(product => ReleasedProductMapper.IsPublic(product, code))
                    && !next.Products.Any(product => ReleasedProductMapper.IsPublic(product, code)))
                .Select(code => $"every product in {code}")
                .ToArray();
        return
        [
            .. whole,
            .. products.Removed.Select(product => $"product '{product.Name}' ({product.Id})"),
            .. products.Changed
                .Where(product => product.RemovedLocales.Count > 0)
                .Select(product =>
                    $"product '{product.Name}' ({product.Id}) in {string.Join(", ", product.RemovedLocales)}"),
            .. collections.Removed.Select(collection => $"collection '{collection.Name}' ({collection.Id})"),
        ];
    }

    private static string Name(ReleasedProduct product)
    {
        return ReleasedProductMapper.PublicLocales(product)
            .Select(code => product.Locales.For(code).Name)
            .FirstOrDefault() ?? product.Id;
    }
}
