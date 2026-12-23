namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>One image a product release shows; its key keeps the image from being deleted.</summary>
public sealed class ProductReleaseImageRecord
{
    public Guid ReleaseId { get; set; }
    public string Sha256 { get; set; } = "";
}
