namespace BrandWorkspace.Domain.Sourcing.Constants;

/// <summary>Holds the bounds of supplier media, matching the database CHECK constraints.</summary>
public static class SourcingMediaConstants
{
    /// <summary>Holds the largest image, in bytes.</summary>
    public const int MaximumImageBytes = 20 * 1024 * 1024;

    /// <summary>Holds the largest PDF, in bytes.</summary>
    public const int MaximumPdfBytes = 25 * 1024 * 1024;

    /// <summary>Holds the largest video, in bytes.</summary>
    public const int MaximumVideoBytes = 64 * 1024 * 1024;

    /// <summary>Holds the longest side of an image, in pixels.</summary>
    public const int MaximumDimension = 8192;

    /// <summary>Holds the most pixels of an image.</summary>
    public const long MaximumPixels = 50_000_000;

    /// <summary>Holds the most media items one assignment moves.</summary>
    public const int MaximumAssignedMedia = 200;

    /// <summary>Holds the longest caption.</summary>
    public const int CaptionMaxLength = 2000;

    /// <summary>Holds the longest source label.</summary>
    public const int SourceLabelMaxLength = 200;

    /// <summary>Holds the longest source message id.</summary>
    public const int SourceMessageMaxLength = 200;

    /// <summary>Holds the longest stored file name.</summary>
    public const int OriginalNameMaxLength = 255;
}
