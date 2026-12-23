namespace OcharoCatalogue.Infrastructure.Catalogue.Media.Constants;

/// <summary>Holds the bounds of stored images and of the calls made for them.</summary>
internal static class MediaLimits
{
    /// <summary>Holds the most pixels one image may have, in megapixels.</summary>
    public const int MaximumMegapixels = 64;

    /// <summary>Holds the most files checked at once.</summary>
    public const int MaximumParallelChecks = 8;

    /// <summary>Holds the most page images decoded at once for a preview, each up to 128 MB of pixels.</summary>
    public const int MaximumParallelPreviews = 2;

    /// <summary>Holds the most requests that wait for their turn to make a page preview.</summary>
    public const int MaximumWaitingPreviews = 32;

    /// <summary>Holds the most signed links kept in memory.</summary>
    public const int MaximumLinks = 10_000;

    /// <summary>Holds how soon a refused preview is worth asking for again.</summary>
    public static readonly TimeSpan PreviewRetryAfter = TimeSpan.FromSeconds(5);

    /// <summary>Holds how long a reused link must still be valid, so a slow page can follow it.</summary>
    public static readonly TimeSpan LinkReserve = TimeSpan.FromMinutes(5);
}
