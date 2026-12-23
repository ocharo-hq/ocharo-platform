namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Represents what the editions query reads of a release: its columns and a few document fields.</summary>
internal sealed record EditionCardRow(
    Guid Id,
    string Slug,
    string Title,
    string Description,
    string Locale,
    DateTimeOffset CreatedAtUtc,
    bool HasWeb,
    bool HasPdf);
