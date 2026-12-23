namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a brand release entity.</summary>
public sealed record ReleaseEntity
{
    /// <summary>Gets or sets the release's version.</summary>
    public required int Version { get; set; }

    /// <summary>Gets or sets when the release was published.</summary>
    public required DateTimeOffset PublishedAt { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who published the release.</summary>
    public string? PublishedBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who published the release.</summary>
    public string? PublishedByName { get; set; }

    /// <summary>Gets or sets the release's stored document.</summary>
    public required string Json { get; set; }
}
