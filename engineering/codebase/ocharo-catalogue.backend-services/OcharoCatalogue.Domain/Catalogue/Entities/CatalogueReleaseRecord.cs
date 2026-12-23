namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>The payload and source fingerprint never change after preparation.</summary>
public sealed class CatalogueReleaseRecord
{
    public Guid Id { get; set; }
    public Guid DesignId { get; set; }
    public int DesignRevision { get; set; }
    public string Slug { get; set; } = "";
    public string Locale { get; set; } = "";
    public DateTimeOffset CreatedAtUtc { get; set; }

    /// <summary>When it was last published; null while it was not.</summary>
    public DateTimeOffset? PublishedAtUtc { get; set; }

    /// <summary>When it was first published; null while it was published once or never.</summary>
    public DateTimeOffset? FirstPublishedAtUtc { get; set; }
    public DateTimeOffset? WithdrawnAtUtc { get; set; }
    public string Fingerprint { get; set; } = "";
    public string ProductIdsJson { get; set; } = "[]";

    /// <summary>The products its preparation left out, each with why; null from before that was kept.</summary>
    public string? ExcludedProductsJson { get; set; }
    public string Json { get; set; } = "";

    /// <summary>The people who prepared, published and withdrew it; null where no session was recorded.</summary>
    public string? PreparedBySubject { get; set; }
    public string? PreparedByName { get; set; }
    public string? PublishedBySubject { get; set; }
    public string? PublishedByName { get; set; }
    public string? FirstPublishedBySubject { get; set; }
    public string? FirstPublishedByName { get; set; }
    public string? WithdrawnBySubject { get; set; }
    public string? WithdrawnByName { get; set; }
}
