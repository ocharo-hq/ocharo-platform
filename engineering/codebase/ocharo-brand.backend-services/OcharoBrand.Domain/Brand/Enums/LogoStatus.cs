namespace OcharoBrand.Domain.Brand.Enums;

/// <summary>Refers to where a logo version stands in its review.</summary>
public enum LogoStatus
{
    /// <summary>Refers to a file still under review.</summary>
    Draft,

    /// <summary>Refers to a file an approver accepted.</summary>
    Approved,
}
