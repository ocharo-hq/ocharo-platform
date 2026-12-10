namespace BrandWorkspace.Domain.Preparation.Enums;

/// <summary>Refers to the operations on a draft's review state.</summary>
public enum ReviewAction
{
    /// <summary>Requests review of the current draft.</summary>
    Request,

    /// <summary>Approves the current draft.</summary>
    Approve,

    /// <summary>Revokes the current review decision.</summary>
    Revoke,
}
