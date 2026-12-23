using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Mappers;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;

/// <summary>Maps a published release to the edition the public reader shows.</summary>
public static class PublishedEditionMapper
{
    /// <summary>Maps <paramref name="release"/> to its edition, with preview addresses beside the originals.</summary>
    /// <param name="release">The published release.</param>
    /// <param name="publishedAtUtc">When the release was published.</param>
    /// <param name="availableLocales">The languages the catalogue is published in.</param>
    public static PublishedEdition ToEdition(
        CataloguePreparedRelease release,
        DateTimeOffset? publishedAtUtc,
        IReadOnlyList<string> availableLocales)
    {
        return new PublishedEdition(
            release.Id,
            release.DesignId,
            release.DesignRevision,
            release.Slug,
            release.Title,
            release.Description,
            release.Locale,
            release.CreatedAtUtc,
            publishedAtUtc,
            availableLocales,
            release.Web,
            release.Products.Select(WithPreviews).ToArray(),
            ToPdf(release));
    }

    // A release prepared before its images had previews froze none; the preview route answers for every image.
    private static PublicProduct WithPreviews(PublicProduct product)
    {
        return product with
        {
            Images = product.Images
                .Select(image => image with { PreviewUrl = CatalogueUrls.Preview(image.Sha256) })
                .ToArray(),
        };
    }

    private static PublishedEditionPdf? ToPdf(CataloguePreparedRelease release)
    {
        if (release.PdfAsset is null)
        {
            return null;
        }

        var pages = release.Pages
            .Select((page, index) => new PublishedEditionPage(
                page.Id,
                index + 1,
                page.Title,
                page.WidthMm,
                page.HeightMm,
                page.ProductIds,
                AssetUrl(release, page.PngAsset),
                AssetUrl(release, page.PdfAsset),
                AssetUrl(
                    release,
                    page.PngAsset,
                    "/preview")))
            .ToArray();
        return new PublishedEditionPdf(AssetUrl(release, release.PdfAsset), pages);
    }

    private static string AssetUrl(
        CataloguePreparedRelease release,
        string asset,
        string suffix = "")
    {
        return $"/api/public/catalogue/editions/{Uri.EscapeDataString(release.Slug)}"
            + $"/assets/{Uri.EscapeDataString(asset)}{suffix}"
            + $"?locale={Uri.EscapeDataString(release.Locale)}&release={release.Id:D}";
    }
}
