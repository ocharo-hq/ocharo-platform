namespace BrandWorkspace.Api.Commerce.Models;

/// <summary>Represents a publication at the draft revision the owner saw, with its reason.</summary>
/// <param name="ExpectedRevision">The draft revision the owner saw.</param>
/// <param name="Note">The reason for publishing.</param>
/// <param name="AllowRemovals">Whether what the live release serves may leave the public site.</param>
/// <param name="EditionIds">The prepared catalogue editions this publish approves.</param>
public sealed record ReleaseRequest(
    int ExpectedRevision,
    string Note,
    bool AllowRemovals = false,
    IReadOnlyList<Guid>? EditionIds = null);
