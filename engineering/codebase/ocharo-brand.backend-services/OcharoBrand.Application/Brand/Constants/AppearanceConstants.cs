namespace OcharoBrand.Application.Brand.Constants;

/// <summary>Holds the limits an appearance is bound by.</summary>
public static class AppearanceConstants
{
    /// <summary>Holds the longest allowed appearance name length.</summary>
    public const int MaxNameLength = 120;

    /// <summary>Holds the longest allowed appearance note length.</summary>
    public const int MaxNoteLength = 500;

    /// <summary>Holds the longest allowed event link label length.</summary>
    public const int MaxLinkLabelLength = 60;

    /// <summary>Holds the longest allowed event link address length.</summary>
    public const int MaxLinkUrlLength = 500;

    /// <summary>Holds the longest allowed appearance window, in days.</summary>
    public const int MaxWindowDays = 92;

    /// <summary>Holds the revision a new appearance starts at.</summary>
    public const int FirstRevision = 1;
}
