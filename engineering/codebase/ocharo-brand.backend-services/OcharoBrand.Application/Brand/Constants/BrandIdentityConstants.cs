namespace OcharoBrand.Application.Brand.Constants;

/// <summary>Holds the limits a brand identity's texts, lists and fonts are bound by.</summary>
public static class BrandIdentityConstants
{
    /// <summary>Holds the longest allowed brand name length.</summary>
    public const int MaxNameLength = 60;

    /// <summary>Holds the longest allowed spelling rule length.</summary>
    public const int MaxSpellingRuleLength = 1000;

    /// <summary>Holds the longest allowed length of one language of a descriptor, tagline or location.</summary>
    public const int MaxLocalizedTextLength = 200;

    /// <summary>Holds the longest allowed voice notes length.</summary>
    public const int MaxVoiceNotesLength = 2000;

    /// <summary>Holds the largest allowed number of palette colours.</summary>
    public const int MaxColorCount = 24;

    /// <summary>Holds the longest allowed colour or link key length.</summary>
    public const int MaxKeyLength = 40;

    /// <summary>Holds the longest allowed colour name length.</summary>
    public const int MaxColorNameLength = 60;

    /// <summary>Holds the longest allowed colour role length.</summary>
    public const int MaxColorRoleLength = 40;

    /// <summary>Holds the largest allowed number of links.</summary>
    public const int MaxLinkCount = 24;

    /// <summary>Holds the longest allowed link label length.</summary>
    public const int MaxLinkLabelLength = 60;

    /// <summary>Holds the longest allowed link handle length.</summary>
    public const int MaxLinkHandleLength = 80;

    /// <summary>Holds the longest allowed link address length.</summary>
    public const int MaxLinkUrlLength = 500;

    /// <summary>Holds the longest allowed font family length.</summary>
    public const int MaxFontFamilyLength = 80;

    /// <summary>Holds the longest allowed typography notes length.</summary>
    public const int MaxTypographyNotesLength = 500;
}
