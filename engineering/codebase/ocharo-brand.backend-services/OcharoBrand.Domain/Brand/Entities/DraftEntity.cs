namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a brand draft entity.</summary>
public sealed record DraftEntity
{
    /// <summary>Gets or sets the draft's id.</summary>
    public required string Id { get; set; }

    /// <summary>Gets or sets the draft's revision.</summary>
    public required int Revision { get; set; }

    /// <summary>Gets or sets when the draft was last saved.</summary>
    public required DateTimeOffset UpdatedAt { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who last saved the draft.</summary>
    public string? UpdatedBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who last saved the draft.</summary>
    public string? UpdatedByName { get; set; }

    /// <summary>Gets or sets the draft's stored document.</summary>
    public required string Json { get; set; }
}
