namespace BrandWorkspace.Domain.Sourcing.Constants;

/// <summary>Holds the bounds of sourcing text, matching the database CHECK constraints.</summary>
public static class SourcingConstants
{
    /// <summary>Holds the longest supplier name.</summary>
    public const int SupplierNameMaxLength = 160;

    /// <summary>Holds the longest city.</summary>
    public const int CityMaxLength = 120;

    /// <summary>Holds the longest website or source link.</summary>
    public const int UrlMaxLength = 2048;

    /// <summary>Holds the longest supplier note.</summary>
    public const int SupplierNotesMaxLength = 8000;

    /// <summary>Holds the longest person name.</summary>
    public const int PersonNameMaxLength = 160;

    /// <summary>Holds the longest person role.</summary>
    public const int RoleMaxLength = 120;

    /// <summary>Holds the longest note on a person or a route.</summary>
    public const int NotesMaxLength = 4000;

    /// <summary>Holds the longest route label.</summary>
    public const int RouteLabelMaxLength = 120;

    /// <summary>Holds the longest route destination.</summary>
    public const int DestinationMaxLength = 512;

    /// <summary>Holds the longest email address.</summary>
    public const int EmailMaxLength = 254;

    /// <summary>Holds the longest search text.</summary>
    public const int SearchMaxLength = 120;

    /// <summary>Holds the largest page of a list.</summary>
    public const int PageMaxLimit = 200;

    /// <summary>Holds the furthest offset of a list.</summary>
    public const int PageMaxOffset = 1_000_000;
}
