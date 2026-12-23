namespace OcharoBrand.Application.Brand.Constants;

/// <summary>Holds the formats of the values an operator types into Brand.</summary>
public static class BrandFormatConstants
{
    /// <summary>Holds the pattern for a <c>#RRGGBB</c> colour.</summary>
    public const string HexColorPattern = @"^#[0-9a-fA-F]{6}\z";

    /// <summary>Holds the pattern for a kebab-case key, which becomes part of a CSS token's name.</summary>
    public const string KeyPattern = @"^[a-z0-9]+(?:-[a-z0-9]+)*\z";

    /// <summary>Holds the pattern for one font family name.</summary>
    public const string FontFamilyPattern = @"^[\p{L}\p{N}][\p{L}\p{N} \-]*\z";
}
