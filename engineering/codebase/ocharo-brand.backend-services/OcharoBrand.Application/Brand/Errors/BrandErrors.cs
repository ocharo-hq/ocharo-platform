using OcharoBrand.Application.Brand.Constants;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Factories;

namespace OcharoBrand.Application.Brand.Errors;

/// <summary>Creates Brand's application errors; a coded error also names its failure in <see cref="BrandErrorCodes.Key"/>.</summary>
public static class BrandErrors
{
    /// <summary>A command refused on its input.</summary>
    public static AppError Invalid(string message) => AppErrorFactory.Validation(message);

    /// <summary>A missing item, named by <paramref name="what"/>.</summary>
    public static AppError NotFound(string what) => AppErrorFactory.NotFound($"{what} was not found.");

    /// <summary>A command the current state refuses, such as a stale revision.</summary>
    public static AppError Conflict(string message) => AppErrorFactory.Conflict(message);

    /// <summary>A save or cancel of an appearance another one changed first.</summary>
    public static AppError AppearanceStale(int revision) =>
        AppErrorFactory.Conflict($"The appearance was saved elsewhere (now revision {revision}). Reload before saving.");

    /// <summary>A save or cancel of an appearance that no longer runs.</summary>
    public static AppError AppearanceCancelled() => AppErrorFactory.Conflict("The appearance was cancelled. Schedule a new one instead.");

    /// <summary>A window that meets another scheduled appearance's, named when it is known.</summary>
    public static AppError AppearanceOverlap(string? name = null) => AppErrorFactory.Conflict(
        $"Overlaps {(name is null ? "another scheduled appearance" : $"“{name}”")}. Change the dates or cancel it first.");

    /// <summary>A save that met another save still finishing in the store.</summary>
    public static AppError Busy() => AppErrorFactory.Conflict("Another save is finishing. Reload and retry.");

    /// <summary>An upload that is empty or larger than <paramref name="maximumBytes"/>.</summary>
    public static AppError ImageTooLarge(long maximumBytes) =>
        Coded(AppErrorType.PayloadTooLarge, $"Choose a non-empty image up to {maximumBytes / 1024 / 1024} MB.", BrandErrorCodes.ImageTooLarge);

    /// <summary>An upload that is not a PNG, JPEG or WebP image.</summary>
    public static AppError ImageTypeUnsupported() =>
        Coded(AppErrorType.UnsupportedMediaType, "Only PNG, JPEG and WebP images are accepted.", BrandErrorCodes.ImageTypeUnsupported);

    /// <summary>An upload over <see cref="LogoConstants.MaxImagePixels"/> or <see cref="LogoConstants.MaxImageSide"/>.</summary>
    public static AppError ImageDimensionsTooLarge() => Coded(
        AppErrorType.Validation,
        $"Choose an image of up to {LogoConstants.MaxImagePixels / 1_000_000} megapixels and {LogoConstants.MaxImageSide} pixels a side.",
        BrandErrorCodes.ImageDimensionsTooLarge);

    /// <summary>An upload whose bytes are damaged or incomplete, or that holds more than one frame.</summary>
    public static AppError ImageInvalid() =>
        AppErrorFactory.Validation("Use a complete single-frame PNG, JPEG or WebP image within 20 megapixels and 8192 pixels a side.");

    /// <summary>A stored file WoD Files no longer holds.</summary>
    public static AppError FilesGone() => AppErrorFactory.NotFound("The file is gone from WoD Files.");

    /// <summary>WoD Files out of reach.</summary>
    public static AppError FilesUnavailable() => AppErrorFactory.ExternalUnavailable("WoD Files is unavailable; try again shortly.");

    /// <summary>A WoD Files refusal Brand has no closer kind for.</summary>
    public static AppError FilesRefused(string message) =>
        Coded(AppErrorType.ExternalRejected, $"WoD Files refused the call: {message}", BrandErrorCodes.FilesRefused);

    /// <summary>A private API request without a session.</summary>
    public static AppError SignInRequired() =>
        Coded(AppErrorType.Unauthorized, "Sign in to continue", BrandErrorCodes.SignInRequired);

    /// <summary>A session outside the organization Brand serves.</summary>
    public static AppError OrganizationAccessRequired() =>
        Coded(AppErrorType.Forbidden, "This account is not a member of the Ocharo organization", BrandErrorCodes.OrganizationAccessRequired);

    /// <summary>An unsafe request without <c>brand:edit</c>.</summary>
    public static AppError EditPermissionRequired() =>
        Coded(AppErrorType.Forbidden, "Editing access is required", BrandErrorCodes.EditPermissionRequired);

    /// <summary>A change that can reach consumers without <c>brand:approve</c>.</summary>
    public static AppError ApprovalPermissionRequired() =>
        Coded(AppErrorType.Forbidden, "Publication approval access is required", BrandErrorCodes.ApprovalPermissionRequired);

    /// <summary>A session route reached over plain HTTP.</summary>
    public static AppError HttpsRequired() =>
        Coded(AppErrorType.Validation, "HTTPS is required", BrandErrorCodes.HttpsRequired);

    /// <summary>A brand route reached while the retired SQLite store waits for its copy into PostgreSQL.</summary>
    public static AppError StorageMoving() =>
        Coded(AppErrorType.ExternalUnavailable, "Brand storage is moving; try again shortly.", BrandErrorCodes.StorageMoving);

    private static AppError Coded(AppErrorType type, string message, string code)
    {
        return AppError.Of(type, message, new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            [BrandErrorCodes.Key] = code,
            [AppErrorProblemDetailsFactory.ExtensionsMetadataKey] =
                new Dictionary<string, object?>(StringComparer.Ordinal) { [BrandErrorCodes.Key] = code },
        });
    }
}
