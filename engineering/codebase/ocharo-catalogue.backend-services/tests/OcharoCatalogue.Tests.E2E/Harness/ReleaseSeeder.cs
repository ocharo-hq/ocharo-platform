using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using SkiaSharp;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Fills a running host with an approved product, its designs and their prepared releases.</summary>
public sealed class ReleaseSeeder(IServiceProvider services)
{
    public const string ProductId = "nimcha-v01";

    private static readonly byte[] Document = Pdf();

    private readonly CatalogueClient client = new(services);

    public TestDesigns Designs => new(client);

    public TestReleases Releases => new(client);

    public TestProductReleases ProductReleases => new(client);

    /// <summary>Stores one image per shade and an approved product that shows them all.</summary>
    public async Task<IReadOnlyList<MediaBlobRecord>> SeedProductAsync(params byte[] shades)
    {
        await using var scope = services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IMediaStore>();
        var images = new List<MediaBlobRecord>();
        foreach (var shade in shades)
        {
            images.Add(await store.StoreAsync(CatalogueHarness.Png(shade), CancellationToken.None));
        }

        var copy = new ProductLocale("approved", "Vest", "Silk", null, null);
        var product = new ProductDocument
        {
            Id = ProductId,
            GarmentType = "nimcha",
            VariantCode = "v01",
            Status = "active",
            Locales = new(copy, copy, copy) { Additional = new Dictionary<string, ProductLocale> { ["fr"] = copy } },
            Media = images
                .Select((image, index) => new ProductMedia(
                    $"photo-{index}",
                    "model",
                    $"photo-{index}.png",
                    image.ContentType,
                    image.ByteLength,
                    image.Sha256,
                    image.Width,
                    image.Height,
                    true,
                    null,
                    null))
                .ToArray(),
            Pricing = new("UZS", "confirmed", [new(1, null, 250_000)], null),
        };
        await scope.ServiceProvider.GetRequiredService<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(product, 1, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow),
            "Seed",
            CancellationToken.None);
        return images;
    }

    /// <summary>Stores an approved product and publishes the first product release with it.</summary>
    public async Task<ProductReleaseSummary> PublishProductAsync(params byte[] shades)
    {
        await SeedProductAsync(shades.Length == 0 ? [81] : shades);
        return await ProductReleases.PublishNowAsync();
    }

    /// <summary>Saves a design with one web page and one PDF page.</summary>
    public Task<CatalogueDesignDetail> SaveDesignAsync(
        string slug = "spring",
        string locale = "en",
        Guid? id = null,
        int? expectedRevision = null)
    {
        var input = new CatalogueDesignInput("Spring", Snapshot(slug, locale), expectedRevision);
        return Designs.SaveAsync(id, input, CancellationToken.None);
    }

    /// <summary>Prepares a release of the design's revision from its PDF, page PDF and page image.</summary>
    public async Task<CataloguePreparedRelease> PrepareAsync(Guid designId, int revision = 1)
    {
        var preparation = JsonSerializer.SerializeToElement(
            await Releases.PreparationAsync(designId, CancellationToken.None),
            CatalogueJson.Options);
        return await Releases.PrepareAsync(
            designId,
            revision,
            preparation.GetProperty("fingerprint").GetString()!,
            Artifacts(),
            CancellationToken.None);
    }

    /// <summary>Publishes a prepared release.</summary>
    public Task<CatalogueReleaseSummary> PublishAsync(CataloguePreparedRelease release)
    {
        return Releases.PublishAsync(release.DesignId, release.Id, release.DesignRevision, CancellationToken.None);
    }

    /// <summary>Builds the files a render uploads.</summary>
    public static Dictionary<string, byte[]> Artifacts()
    {
        return new Dictionary<string, byte[]>
        {
            ["catalogue.pdf"] = Document,
            ["page-cover.pdf"] = Document,
            ["page-cover.png"] = CatalogueHarness.Png(81, 1240, 1754),
        };
    }

    /// <summary>Builds a snapshot with one web page and one PDF page named <c>cover</c>.</summary>
    public static JsonElement Snapshot(string slug = "spring", string locale = "en", object? catalogueSource = null)
    {
        var cover = new Dictionary<string, object>
        {
            ["id"] = "cover",
            ["title"] = "Cover",
            ["width"] = 210,
            ["height"] = 297,
            ["background"] = "#ffffff",
            ["elements"] = Array.Empty<object>(),
        };
        if (catalogueSource is not null)
        {
            cover["catalogueSource"] = catalogueSource;
        }

        return JsonSerializer.SerializeToElement(
            new
            {
                schemaVersion = 1,
                kind = "catalogue",
                templateId = "catalogue-blank",
                locale,
                catalogue = new
                {
                    slug,
                    description = "Spring selection",
                    isActive = true,
                    outputs = new { web = true, pdf = true },
                    web = new
                    {
                        theme = "grid",
                        pages = new[]
                        {
                            new { id = "one", title = "Vests", layout = "grid", isActive = true, productIds = new[] { ProductId } },
                        },
                    },
                },
                productRevisions = new Dictionary<string, int> { [ProductId] = 1 },
                pages = new[] { cover },
            },
            CatalogueJson.Options);
    }

    private static byte[] Pdf()
    {
        using var output = new MemoryStream();
        using (var document = SKDocument.CreatePdf(output))
        {
            document.BeginPage(210 * 72 / 25.4f, 297 * 72 / 25.4f).Clear(SKColors.White);
            document.EndPage();
            document.Close();
        }

        return output.ToArray();
    }
}
