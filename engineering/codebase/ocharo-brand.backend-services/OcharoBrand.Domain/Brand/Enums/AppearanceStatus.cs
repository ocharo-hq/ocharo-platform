namespace OcharoBrand.Domain.Brand.Enums;

/// <summary>Refers to where a brand appearance stands in its lifecycle.</summary>
public enum AppearanceStatus
{
    /// <summary>Refers to an appearance that shows inside its window.</summary>
    Scheduled,

    /// <summary>Refers to an appearance that never shows again.</summary>
    Cancelled,
}
