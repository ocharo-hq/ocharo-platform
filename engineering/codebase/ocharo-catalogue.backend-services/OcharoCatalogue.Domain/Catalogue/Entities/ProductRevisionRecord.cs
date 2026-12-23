namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>An immutable snapshot of one saved product revision.</summary>
public sealed class ProductRevisionRecord
{
    public Guid Id { get; set; }
    public string ProductId { get; set; } = "";
    public int Revision { get; set; }
    public DateTimeOffset SavedAt { get; set; }
    public string Summary { get; set; } = "";
    public string Json { get; set; } = "";

    /// <summary>The person who saved it; null when the host did, or a build that names nobody.</summary>
    public string? SavedBySubject { get; set; }

    /// <summary>The person's name, or the host's own beside no subject; null for an earlier build's save.</summary>
    public string? SavedByName { get; set; }
}
