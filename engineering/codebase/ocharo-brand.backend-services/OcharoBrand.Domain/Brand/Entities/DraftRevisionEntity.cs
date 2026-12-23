namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a brand draft revision entity.</summary>
public sealed record DraftRevisionEntity
{
    /// <summary>Gets or sets the snapshot's id.</summary>
    public required Guid Id { get; set; }

    /// <summary>Gets or sets the draft revision the snapshot holds.</summary>
    public required int Revision { get; set; }

    /// <summary>Gets or sets when the revision was saved.</summary>
    public required DateTimeOffset SavedAt { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who saved the revision.</summary>
    public string? SavedBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who saved the revision.</summary>
    public string? SavedByName { get; set; }

    /// <summary>Gets or sets the revision's one-line summary.</summary>
    public required string Summary { get; set; }

    /// <summary>Gets or sets the revision's stored document.</summary>
    public required string Json { get; set; }
}
