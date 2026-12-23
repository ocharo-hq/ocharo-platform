using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Media.Enums;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.Publishing.Services;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Infrastructure.Catalogue.Publishing.FoundationServices;

/// <summary>Provides the check that every image and artifact of a release is stored, intact and readable.</summary>
public sealed class MediaVerificationService(IMediaStore media, IReleaseAssetStore releaseAssets)
{
    /// <summary>
    /// Checks every image in <paramref name="hashes"/>; the first that fails names the error, else null.
    /// </summary>
    /// <param name="hashes">The SHA-256 of each image.</param>
    /// <param name="ct">The token that cancels the check.</param>
    public async Task<AppError?> VerifyAsync(IEnumerable<string> hashes, CancellationToken ct)
    {
        var images = hashes.Distinct(StringComparer.Ordinal).ToArray();
        var checks = await media.CheckRangeAsync(images, ct);
        return images.Select(hash => ImageError(checks[hash])).FirstOrDefault(error => error is not null);
    }

    /// <summary>
    /// Checks every release artifact in <paramref name="hashes"/>; the first that fails names the error, else null.
    /// </summary>
    /// <param name="hashes">The SHA-256 of each artifact.</param>
    /// <param name="ct">The token that cancels the check.</param>
    public async Task<AppError?> VerifyArtifactsAsync(IEnumerable<string> hashes, CancellationToken ct)
    {
        var artifacts = hashes.Distinct(StringComparer.Ordinal).ToArray();
        var checks = await releaseAssets.CheckRangeAsync(artifacts, ct);
        return artifacts.Select(hash => ArtifactError(checks[hash])).FirstOrDefault(error => error is not null);
    }

    private static AppError? ImageError(MediaCheck check)
    {
        return check switch
        {
            MediaCheck.Missing => CatalogueErrors.Invalid(
                "A selected catalogue image is missing. Upload it again before publishing."),
            MediaCheck.Corrupt => CatalogueErrors.Invalid(
                "A selected catalogue image failed its integrity check. Upload it again."),
            MediaCheck.Unavailable => CatalogueErrors.Invalid(
                "A selected catalogue image is unavailable. Upload it again before publishing."),
            _ => null,
        };
    }

    private static AppError? ArtifactError(MediaCheck check)
    {
        return check switch
        {
            MediaCheck.Missing or MediaCheck.Corrupt => CatalogueErrors.Invalid(
                "A file of this release is no longer stored. Prepare the release again before publishing."),
            MediaCheck.Unavailable => CatalogueErrors.FilesUnavailable("WoD Files is unavailable; try again shortly."),
            _ => null,
        };
    }
}
