namespace BrandWorkspace.Domain.DesignDocuments.Models;

/// <summary>Lists saved documents without transferring editor snapshots.</summary>
public sealed record DesignDocumentSummary(
    Guid Id,
    Guid OrganizationId,
    string Kind,
    string Title,
    int Revision,
    bool Archived,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc)
{
    public string? Locale { get; init; }
    public CatalogueSummary? Catalogue { get; init; }

    /// <summary>Gets the first active page's cover; none for a design without one.</summary>
    public DesignCover? Cover { get; init; }
}
