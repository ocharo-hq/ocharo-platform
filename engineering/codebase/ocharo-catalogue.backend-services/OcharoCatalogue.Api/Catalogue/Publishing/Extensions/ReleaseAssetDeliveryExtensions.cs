using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Api.Catalogue.Core.Mappers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Extensions;

/// <summary>Extends a release artifact with its HTTP response.</summary>
internal static class ReleaseAssetDeliveryExtensions
{
    /// <summary>Maps an artifact to a redirect to WoD Files, or its bytes with their tag and any range asked.</summary>
    /// <param name="asset">The artifact.</param>
    /// <param name="isPreview">Whether it is a page's preview, shown in place rather than downloaded.</param>
    public static IActionResult ToActionResult(this ReleaseAssetDelivery asset, bool isPreview)
    {
        if (asset.Location is { } location)
        {
            return new RedirectResult(location.AbsoluteUri);
        }

        return new FileStreamResult(asset.Content!, asset.ContentType)
        {
            EntityTag = EntityTagMapper.ToEntityTag(asset.Sha256, isPreview),
            EnableRangeProcessing = true,
            FileDownloadName = isPreview ? null : asset.FileName,
        };
    }
}
