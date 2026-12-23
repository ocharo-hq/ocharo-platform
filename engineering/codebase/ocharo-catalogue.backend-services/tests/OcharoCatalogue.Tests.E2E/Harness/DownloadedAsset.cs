using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>A release artifact as a reader gets it: its bytes, or the WoD Files link to them.</summary>
public sealed record DownloadedAsset(
    string FileName,
    string Sha256,
    string ContentType,
    byte[]? Bytes,
    Uri? Location)
{
    /// <summary>Reads the artifact to its end, as the response to a request does.</summary>
    public static async Task<DownloadedAsset> ReadAsync(ReleaseAssetDelivery delivery)
    {
        byte[]? bytes = null;
        if (delivery.Content is { } content)
        {
            await using var _ = content;
            using var copy = new MemoryStream();
            await content.CopyToAsync(copy);
            bytes = copy.ToArray();
        }

        return new DownloadedAsset(delivery.FileName, delivery.Sha256, delivery.ContentType, bytes, delivery.Location);
    }
}
