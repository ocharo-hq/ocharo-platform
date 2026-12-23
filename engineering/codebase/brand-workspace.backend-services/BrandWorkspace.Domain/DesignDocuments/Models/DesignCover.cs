namespace BrandWorkspace.Domain.DesignDocuments.Models;

/// <summary>Represents what a list needs to draw a design's cover: its first active page, simplified.</summary>
/// <param name="Background">The page's background, as the editor stored it.</param>
/// <param name="BrandId">The brand whose commerce media holds the image.</param>
/// <param name="ImageSha256">The first commerce image on the page.</param>
public sealed record DesignCover(string? Background, Guid? BrandId, string? ImageSha256);
