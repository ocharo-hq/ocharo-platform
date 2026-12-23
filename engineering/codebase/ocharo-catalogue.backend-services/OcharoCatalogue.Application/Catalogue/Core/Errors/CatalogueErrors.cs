using OcharoCatalogue.Application.Catalogue.Core.Constants;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Factories;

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
    /// <param name="reason">The <see cref="CatalogueProblemReasons"/> a program tells it from another by.</param>
    /// <param name="members">What else the problem carries, by its JSON name.</param>
    public static AppError Conflict(
        string message,
        string reason,
        IReadOnlyDictionary<string, object?>? members = null)
    {
        return Reasoned(
            AppErrorType.Conflict,
            message,
            reason,
            members);
    }

    /// <summary>Creates the error of a product save from an older revision than the saved one.</summary>
    /// <param name="revision">The product's revision now.</param>
    public static AppError StaleProduct(int revision)
    {
        return Conflict(
            $"The product was saved elsewhere (now revision {revision}). Reload before saving.",
            CatalogueProblemReasons.StaleRevision);
    }

    /// <summary>Creates the error of a design save from an older revision than the saved one.</summary>
    public static AppError StaleDesign()
    {
        return Conflict("The catalogue changed. Reload before saving.", CatalogueProblemReasons.StaleRevision);
    }

    /// <summary>Creates the error of a write to an archived design.</summary>
    public static AppError ArchivedDesign()
    {
        return Conflict("This catalogue is archived.", CatalogueProblemReasons.Archived);
    }

    /// <summary>Creates the error of a collection save from an older revision than the saved one.</summary>
    public static AppError StaleCollection()
    {
        return Conflict(
            "The collection was saved elsewhere. Reload before saving.",
            CatalogueProblemReasons.StaleRevision);
    }

    /// <summary>Creates the error of a settings save from another revision than the saved one.</summary>
    public static AppError StaleSettings()
    {
        return Conflict(
            "Settings were saved elsewhere. Reload before saving.",
            CatalogueProblemReasons.StaleRevision);
    }

    /// <summary>Creates the error of a product publish whose reviewed changes are not the ones it makes.</summary>
    public static AppError StaleChanges()
    {
        return Conflict(
            "Products, collections or settings changed since you reviewed this publish. Review the changes again.",
            CatalogueProblemReasons.ChangesOutdated);
    }

    /// <summary>Creates the error of a save that met another save still holding the store.</summary>
    public static AppError Busy()
    {
        return Conflict("Another save is finishing. Reload and retry.", CatalogueProblemReasons.Busy);
    }

    /// <summary>Creates the error of the public feed before anybody published a product release.</summary>
    /// <remarks>Never an empty feed: a site reading one takes every product down.</remarks>
    public static AppError NoProductRelease()
    {
        return Reasoned(
            AppErrorType.ExternalUnavailable,
            "The catalogue has not published its products yet. Try again later.",
            CatalogueProblemReasons.NoProductRelease);
    }

    /// <summary>Creates an error whose problem carries a machine reason beside its text.</summary>
    /// <param name="type">The kind of failure, which decides the HTTP status.</param>
    /// <param name="message">What happened and what the person does next.</param>
    /// <param name="reason">The <see cref="CatalogueProblemReasons"/> a program tells it from another by.</param>
    /// <param name="members">What else the problem carries, by its JSON name.</param>
    public static AppError Reasoned(
        AppErrorType type,
        string message,
        string reason,
        IReadOnlyDictionary<string, object?>? members = null)
    {
        var extensions = new Dictionary<string, object?>(members ?? new Dictionary<string, object?>())
        {
            [CatalogueProblemReasons.Key] = reason,
        };
        var metadata = new Dictionary<string, object?>
        {
            [AppErrorProblemDetailsFactory.ExtensionsMetadataKey] = extensions,
        };
        return AppError.Of(
            type,
            message,
            metadata);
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
