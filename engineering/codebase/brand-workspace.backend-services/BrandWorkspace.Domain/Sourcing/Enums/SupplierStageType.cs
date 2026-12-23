namespace BrandWorkspace.Domain.Sourcing.Enums;

/// <summary>Refers to how far a supplier relationship has come.</summary>
public enum SupplierStageType
{
    /// <summary>Refers to a supplier found and not yet contacted.</summary>
    Lead,

    /// <summary>Refers to a supplier contacted and not yet heard from.</summary>
    Contacted,

    /// <summary>Refers to a supplier who answered.</summary>
    Replied,

    /// <summary>Refers to a supplier who quoted.</summary>
    Quoted,

    /// <summary>Refers to a supplier reviewed and accepted.</summary>
    Qualified,

    /// <summary>Refers to a supplier no longer pursued.</summary>
    Dropped,
}
