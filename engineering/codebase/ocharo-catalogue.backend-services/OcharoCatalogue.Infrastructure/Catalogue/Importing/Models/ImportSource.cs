using OcharoCatalogue.Application.Catalogue.Products.Models;

namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.Models;

/// <summary>Represents one workspace product record read for import.</summary>
/// <param name="Id">The product id, the record's folder name.</param>
/// <param name="Input">The product fields the record holds; the garment type is empty when it names none.</param>
/// <param name="Verbatim">The original supplied wording.</param>
/// <param name="Images">The images the record names, in display order.</param>
/// <param name="RelativePath">The record's path under the source folder, kept as provenance.</param>
/// <param name="Sha256">The record file's SHA-256, kept as provenance.</param>
/// <param name="Directory">The record's folder, which its image paths resolve against.</param>
public sealed record ImportSource(
    string Id,
    ProductInput Input,
    string? Verbatim,
    IReadOnlyList<ImportImage> Images,
    string RelativePath,
    string Sha256,
    string Directory);
