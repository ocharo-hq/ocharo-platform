using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Media.Validators;

namespace OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;

/// <summary>Provides public media authority: an image of a live approved product or of a published release.</summary>
public sealed class MediaAccessService(ICatalogueRepository products, IDesignRepository designs)
{
    /// <summary>Tells whether anyone may read the stored image <paramref name="hash"/>.</summary>
    /// <param name="hash">The image's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<bool> IsPublicAsync(string hash, CancellationToken ct)
    {
        if (!MediaBytes.IsSha256(hash) || await products.FindMediaAsync(hash, ct) is null)
        {
            return false;
        }

        return await IsShownByProductAsync(hash, ct) || await IsShownByReleaseAsync(hash, ct);
    }

    private async Task<bool> IsShownByProductAsync(string hash, CancellationToken ct)
    {
        return (await products.GetProductsByMediaHashAsync(hash, ct))
            .Where(row => row.Status == ProductStatus.Active)
            .Select(row => CatalogueJson.Read<ProductDocument>(row.Json))
            .Any(product => ProductPublicationEligibility.ActiveImages(product).Any(image => image.Sha256 == hash)
                && CatalogueLocales.All.Any(locale => ProductPublicationEligibility.Eligible(product, locale)));
    }

    // Pinned historical releases remain accessible until explicitly withdrawn or their design is archived.
    private async Task<bool> IsShownByReleaseAsync(string hash, CancellationToken ct)
    {
        return (await designs.PublicReleasesByMediaHashAsync(hash, ct))
            .Select(row => CatalogueJson.Read<CataloguePreparedRelease>(row.Json))
            .Any(release => release.Products.Any(product => product.Images.Any(image => image.Sha256 == hash)));
    }
}
