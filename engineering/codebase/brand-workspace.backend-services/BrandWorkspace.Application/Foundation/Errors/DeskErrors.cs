using System.Runtime.CompilerServices;
using BrandWorkspace.Application.Foundation.Constants;
using BrandWorkspace.Application.Foundation.Models;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Factories;

namespace BrandWorkspace.Application.Foundation.Errors;

/// <summary>Creates Desk's application errors; each message is safe to show the caller, and the HTTP boundary maps each
/// kind to a status.</summary>
public static class DeskErrors
{
    /// <summary>A request refused on its input.</summary>
    public static AppError Invalid(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Validation, message, null, member, file, line);
    }

    /// <summary>A body or file over its size limit.</summary>
    public static AppError TooLarge(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.PayloadTooLarge, message, null, member, file, line);
    }

    /// <summary>A body whose content type the route does not accept.</summary>
    public static AppError UnsupportedMediaType(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.UnsupportedMediaType, message, null, member, file, line);
    }

    /// <summary>A record missing from the caller's organization.</summary>
    public static AppError NotFound(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.NotFound, message, null, member, file, line);
    }

    /// <summary>A change the current state refuses, such as a stale revision.</summary>
    public static AppError Conflict(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Conflict, message, null, member, file, line);
    }

    /// <summary>A conflict whose problem names its machine-readable reason and the members a client acts on.</summary>
    public static AppError ReasonedConflict(
        string message,
        string reason,
        IReadOnlyDictionary<string, object?> members,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        var extensions = new Dictionary<string, object?>(members) { [ProblemReasonConstants.Key] = reason };
        var metadata = new Dictionary<string, object?>
        {
            [AppErrorProblemDetailsFactory.ExtensionsMetadataKey] = extensions,
        };
        return AppError.Of(AppErrorType.Conflict, message, metadata, member, file, line);
    }

    /// <summary>A save over an older revision; its problem names the current one and who saved since.</summary>
    public static AppError StaleRevision(
        string message,
        int currentRevision,
        IReadOnlyList<RevisionAuthor> savedSince,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        var members = new Dictionary<string, object?>
        {
            ["currentRevision"] = currentRevision,
            ["savedSince"] = savedSince,
        };
        return ReasonedConflict(message, ProblemReasonConstants.RevisionStale, members, member, file, line);
    }

    /// <summary>An action the caller's organization role does not permit.</summary>
    public static AppError Forbidden(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Forbidden, message, null, member, file, line);
    }

    /// <summary>A request without a signed-in person.</summary>
    public static AppError Unauthorized(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Unauthorized, message, null, member, file, line);
    }

    /// <summary>A request refused while the same work is still running.</summary>
    public static AppError Busy(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.TooManyRequests, message, null, member, file, line);
    }

    /// <summary>A dependency, such as WoD Files or the image worker, out of reach.</summary>
    public static AppError Unavailable(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.ExternalUnavailable, message, null, member, file, line);
    }

    /// <summary>A call WoD Files refused for a reason Desk has no closer kind for.</summary>
    public static AppError Upstream(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.ExternalRejected, message, null, member, file, line);
    }
}
