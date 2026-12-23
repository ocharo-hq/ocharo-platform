using System.Security.Cryptography;
using System.Text;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Hashers;

/// <summary>Hashes what a publish would show and what it replaces, so a publish does what was reviewed.</summary>
public static class ProductReleaseFingerprint
{
    /// <summary>Creates the fingerprint of publishing <paramref name="next"/> over a live release.</summary>
    /// <remarks>A save no visitor would notice, such as an internal note, keeps the fingerprint.</remarks>
    /// <param name="liveReleaseId">The live release; null when none is live.</param>
    /// <param name="next">What the next release would hold.</param>
    public static string Create(Guid? liveReleaseId, ProductReleaseSnapshot next)
    {
        var products = next.Products.Select(product => product with { Revision = 0, UpdatedAt = default }).ToArray();
        var data = CatalogueJson.Write(new { liveReleaseId, snapshot = next with { Products = products } });
        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(data)));
    }
}
