using OcharoCatalogue.Application.Catalogue.Core.Constants;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Application.Catalogue.Core.Errors;

/// <summary>Creates the catalogue's application errors; the delivery boundary maps each to its HTTP status.</summary>
public static class CatalogueErrors
{
    /// <summary>Creates the error of a command or query whose input breaks a catalogue rule.</summary>
    /// <param name="message">The rule the input breaks, as the person reads it.</param>
    public static AppError Invalid(string message)
    {
        return AppError.Of(AppErrorType.Validation, message);
    }

    /// <summary>Creates the error of a catalogue item that does not exist.</summary>
    /// <param name="subject">The item, such as <c>Product</c>.</param>
    public static AppError NotFound(string subject)
    {
        return AppError.Of(AppErrorType.NotFound, $"{subject} was not found.");
    }

    /// <summary>
    /// Creates the error of a catalogue item that is gone, in the words of <paramref name="message"/>.
    /// </summary>
    /// <param name="message">What is gone, as the person reads it.</param>
    public static AppError Missing(string message)
    {
        return AppError.Of(AppErrorType.NotFound, message);
    }

    /// <summary>Creates the error of a write that lost to another write or to the item's current state.</summary>
    /// <param name="message">What changed, and what the person does next.</param>
    public static AppError Conflict(string message)
    {
        return AppError.Of(AppErrorType.Conflict, message);
    }

    /// <summary>Creates the error of a save that met another save still holding the store.</summary>
    public static AppError Busy()
    {
        return Conflict("Another save is finishing. Reload and retry.");
    }

    /// <summary>Creates the error of a page preview asked for while too many others are being made.</summary>
    /// <param name="retryAfter">How soon to ask again; the response names it in <c>Retry-After</c>.</param>
    public static AppError PreviewsBusy(TimeSpan retryAfter)
    {
        return AppError.Of(
            AppErrorType.TooManyRequests,
            "Many page previews are being made right now. Try again in a moment.",
            new Dictionary<string, object?> { ["retryAfter"] = (int)retryAfter.TotalSeconds });
    }

    /// <summary>Creates the error of an upload larger than the catalogue accepts.</summary>
    /// <param name="message">The limit, as the person reads it.</param>
    public static AppError TooLarge(string message)
    {
        return AppError.Of(AppErrorType.PayloadTooLarge, message);
    }

    /// <summary>Creates the error of an upload in a format the catalogue does not accept.</summary>
    /// <param name="message">The accepted formats, as the person reads them.</param>
    public static AppError UnsupportedMediaType(string message)
    {
        return AppError.Of(AppErrorType.UnsupportedMediaType, message);
    }

    /// <summary>Creates the error of WoD Files being unreachable just now.</summary>
    /// <param name="message">What to do, as the person reads it.</param>
    public static AppError FilesUnavailable(string message)
    {
        return AppError.Of(AppErrorType.ExternalUnavailable, message);
    }

    /// <summary>Creates the error of a call WoD Files refused.</summary>
    /// <param name="message">The refusal, as the person reads it.</param>
    public static AppError FilesRefused(string message)
    {
        return AppError.Of(AppErrorType.ExternalRejected, message);
    }
}
