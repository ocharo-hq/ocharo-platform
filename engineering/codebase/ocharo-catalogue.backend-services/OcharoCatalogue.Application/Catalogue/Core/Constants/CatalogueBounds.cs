namespace OcharoCatalogue.Application.Catalogue.Core.Constants;

/// <summary>Holds the length, count and value bounds of catalogue input and rows.</summary>
public static class CatalogueBounds
{
    /// <summary>Holds the longest allowed product and collection id length.</summary>
    public const int MaximumIdLength = 64;

    /// <summary>Holds the longest allowed design address slug length.</summary>
    public const int MaximumDesignSlugLength = 100;

    /// <summary>Holds the length of a SHA-256 written in hex.</summary>
    public const int Sha256Length = 64;

    /// <summary>Holds the longest allowed variant code length.</summary>
    public const int MaximumVariantCodeLength = 16;

    /// <summary>Holds the longest allowed design family key length.</summary>
    public const int MaximumDesignFamilyLength = 64;

    /// <summary>Holds the longest allowed size label length.</summary>
    public const int MaximumSizeLength = 12;

    /// <summary>Holds the longest allowed fabric code, decoration code or tag length.</summary>
    public const int MaximumCodeLength = 40;

    /// <summary>Holds the most sizes, fabric codes, decoration codes or tags in one list.</summary>
    public const int MaximumCodes = 20;

    /// <summary>Holds the longest allowed product, collection or garment type name length.</summary>
    public const int MaximumNameLength = 120;

    /// <summary>Holds the longest allowed fabric, decoration or price wording length.</summary>
    public const int MaximumTextLength = 600;

    /// <summary>Holds the longest allowed description or note length.</summary>
    public const int MaximumDescriptionLength = 4000;

    /// <summary>Holds the longest allowed image alt text length.</summary>
    public const int MaximumAltLength = 300;

    /// <summary>Holds the most images one product holds.</summary>
    public const int MaximumImages = 100;

    /// <summary>Holds the most review issues one product holds.</summary>
    public const int MaximumIssues = 100;

    /// <summary>Holds the longest allowed review issue field length.</summary>
    public const int MaximumIssueFieldLength = 120;

    /// <summary>Holds the longest allowed review question length.</summary>
    public const int MaximumQuestionLength = 2000;

    /// <summary>Holds the furthest a sort order sits from zero.</summary>
    public const int MaximumSortOrder = 100_000;

    /// <summary>Holds the most price tiers one product holds.</summary>
    public const int MaximumPriceTiers = 100;

    /// <summary>Holds the highest unit price and the largest bulk price step, in whole currency units.</summary>
    public const long MaximumUnitPrice = 1_000_000_000;

    /// <summary>Holds the most pieces of one size in stock.</summary>
    public const int MaximumStockPerSize = 100_000;

    /// <summary>Holds the most products one collection lists.</summary>
    public const int MaximumCollectionProducts = 1000;

    /// <summary>Holds the longest allowed brand name length.</summary>
    public const int MaximumBrandNameLength = 80;

    /// <summary>Holds the most garment types the settings hold.</summary>
    public const int MaximumGarmentTypes = 50;

    /// <summary>Holds the longest allowed garment type key length.</summary>
    public const int MaximumGarmentKeyLength = 40;

    /// <summary>Holds the most contact lines the settings hold.</summary>
    public const int MaximumContactLines = 8;

    /// <summary>Holds the longest allowed contact line length.</summary>
    public const int MaximumContactLineLength = 200;
}
