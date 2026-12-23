namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>A release artifact whose bytes the database holds, not WoD Files or not there yet.</summary>
public sealed class CatalogueReleaseAssetRecord
{
    public string Sha256 { get; set; } = "";
    public string ContentType { get; set; } = "";
    public byte[] Bytes { get; set; } = [];
}
