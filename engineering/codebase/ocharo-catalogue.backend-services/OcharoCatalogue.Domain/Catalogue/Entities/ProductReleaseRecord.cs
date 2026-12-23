namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>One publication of the product feed; its content never changes, and is deleted once it is old.</summary>
public sealed class ProductReleaseRecord
{
    public Guid Id { get; set; }

    /// <summary>Counts publications from 1; the highest is the one the feed serves, unless it is withdrawn.</summary>
    public int Revision { get; set; }

    public string Note { get; set; } = "";
    public int ProductCount { get; set; }
    public int CollectionCount { get; set; }
    public DateTimeOffset PublishedAtUtc { get; set; }

    /// <summary>The person who published it; null when the host made it.</summary>
    public string? PublishedBySubject { get; set; }
    public string? PublishedByName { get; set; }

    /// <summary>Whether the host made it at a boot, for the reason its note gives.</summary>
    public bool IsMadeBySystem { get; set; }

    /// <summary>The older release it puts back; null for one made from the saved products.</summary>
    public Guid? SourceReleaseId { get; set; }
    public DateTimeOffset? WithdrawnAtUtc { get; set; }
    public string? WithdrawnBySubject { get; set; }
    public string? WithdrawnByName { get; set; }
    public string? WithdrawalReason { get; set; }

    /// <summary>The saved revisions at the time it was made; null once its content was deleted.</summary>
    public string? SourcesJson { get; set; }

    /// <summary>What it shows; null once it was deleted.</summary>
    public string? Json { get; set; }
}
