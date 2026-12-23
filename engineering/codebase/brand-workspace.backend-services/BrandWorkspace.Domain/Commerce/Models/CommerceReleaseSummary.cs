namespace BrandWorkspace.Domain.Commerce.Models;

/// <summary>Represents a release as a brand's history lists it, without its snapshot.</summary>
/// <param name="ActivatedAt">When an owner last made this release live again; none for one only published.</param>
/// <param name="ActivatedBy">The name of the owner who did.</param>
/// <param name="IsLive">Whether the public site serves this release now.</param>
public sealed record CommerceReleaseSummary(
    Guid Id,
    Guid BrandId,
    int Revision,
    int SourceRevision,
    DateTimeOffset PublishedAt,
    string Note,
    DateTimeOffset? WithdrawnAt,
    DateTimeOffset? ActivatedAt,
    string? ActivatedBy,
    bool IsLive);
