namespace BrandWorkspace.Application.Foundation.Constants;

/// <summary>Holds the machine-readable reasons a refusal's problem carries beside its error kind.</summary>
public static class ProblemReasonConstants
{
    /// <summary>Holds the problem member that carries the reason.</summary>
    public const string Key = "reason";

    /// <summary>Holds the reason of a publish that would take something off the public site.</summary>
    public const string PublicationWouldRemove = "publication_would_remove";

    /// <summary>Holds the reason of a save over a revision that is no longer the current one.</summary>
    public const string RevisionStale = "revision_stale";
}
