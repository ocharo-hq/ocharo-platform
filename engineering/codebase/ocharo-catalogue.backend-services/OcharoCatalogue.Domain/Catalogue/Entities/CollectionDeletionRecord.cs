namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>One deleted collection as it was, with who deleted it.</summary>
public sealed class CollectionDeletionRecord
{
    public Guid Id { get; set; }

    /// <summary>The deleted collection's id, which a new collection may take again.</summary>
    public string CollectionId { get; set; } = "";
    public int Revision { get; set; }

    /// <summary>When the deleted revision was saved.</summary>
    public DateTimeOffset SavedAt { get; set; }
    public string Json { get; set; } = "";
    public DateTimeOffset DeletedAtUtc { get; set; }

    /// <summary>The person who deleted it; null when nobody was signed in.</summary>
    public string? DeletedBySubject { get; set; }
    public string? DeletedByName { get; set; }
}
