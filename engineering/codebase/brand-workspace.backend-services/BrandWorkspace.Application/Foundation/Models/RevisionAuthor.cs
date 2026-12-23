namespace BrandWorkspace.Application.Foundation.Models;

/// <summary>Represents what one person saved of a record since the revision a refused save was typed over.</summary>
public sealed record RevisionAuthor
{
    /// <summary>Gets the person's id at Identity.</summary>
    public required string PersonId { get; init; }

    /// <summary>Gets the person's name; none for a person Desk never saw signed in.</summary>
    public string? Person { get; init; }

    /// <summary>Gets how many revisions the person saved.</summary>
    public required int Revisions { get; init; }

    /// <summary>Gets the last revision the person saved.</summary>
    public required int LastRevision { get; init; }

    /// <summary>Gets when the person saved it.</summary>
    public required DateTimeOffset LastSavedAtUtc { get; init; }
}
