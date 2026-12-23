using OcharoCatalogue.Infrastructure.Catalogue.Importing.Enums;

namespace OcharoCatalogue.Infrastructure.Catalogue.Importing.Models;

/// <summary>Represents what an import did with one workspace record.</summary>
/// <param name="Status">How the import left the product.</param>
/// <param name="ImagesStored">The images the record brought.</param>
/// <param name="Notes">What the person should check, one line each.</param>
public sealed record ProductImportResult(
    ProductImportStatus Status,
    int ImagesStored,
    IReadOnlyList<string> Notes);
