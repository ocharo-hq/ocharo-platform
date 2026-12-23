namespace OcharoBrand.Application.Brand.Constants;

/// <summary>Holds the limits a logo version is bound by.</summary>
public static class LogoConstants
{
    /// <summary>Holds the most pixels an image may have.</summary>
    public const long MaxImagePixels = 20_000_000;

    /// <summary>Holds the longest an image may be on either side, in pixels.</summary>
    public const int MaxImageSide = 8192;

    /// <summary>Holds the longest allowed logo note length.</summary>
    public const int MaxNoteLength = 500;

    /// <summary>Holds the longest kept file name length.</summary>
    public const int MaxFileNameLength = 150;

    /// <summary>Holds the file name of an upload without a usable one.</summary>
    public const string FallbackFileName = "logo";
}
