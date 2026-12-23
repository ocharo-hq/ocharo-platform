namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents one page of a published edition's PDF output.</summary>
/// <param name="Id">The page id.</param>
/// <param name="Number">The page's place, from 1.</param>
/// <param name="Title">The page title.</param>
/// <param name="WidthMm">The page width in millimetres.</param>
/// <param name="HeightMm">The page height in millimetres.</param>
/// <param name="ProductIds">The products on the page.</param>
/// <param name="ImageUrl">The address of the full page image.</param>
/// <param name="PdfUrl">The address of the page's own PDF.</param>
/// <param name="PreviewUrl">The address of the page image's web preview.</param>
public sealed record PublishedEditionPage(
    string Id,
    int Number,
    string Title,
    double WidthMm,
    double HeightMm,
    IReadOnlyList<string> ProductIds,
    string ImageUrl,
    string PdfUrl,
    string PreviewUrl);
