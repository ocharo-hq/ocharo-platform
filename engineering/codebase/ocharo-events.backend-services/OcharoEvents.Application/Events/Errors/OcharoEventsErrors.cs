using System.Runtime.CompilerServices;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoEvents.Application.Events.Errors;

/// <summary>Creates the service's application errors; each message is safe to show the caller.</summary>
public static class OcharoEventsErrors
{
    /// <summary>A request refused on its input.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Invalid(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Validation, message, null, member, file, line);
    }

    /// <summary>A record missing from the caller's organization, or an organization the caller cannot read.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError NotFound(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.NotFound, message, null, member, file, line);
    }

    /// <summary>An action the caller's organization permissions do not allow.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Forbidden(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Forbidden, message, null, member, file, line);
    }

    /// <summary>A write made over a record that has since changed.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Conflict(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Conflict, message, null, member, file, line);
    }

    /// <summary>A request without a signed-in person.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Unauthorized(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Unauthorized, message, null, member, file, line);
    }

    /// <summary>A session or organization route reached over plain HTTP.</summary>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError HttpsRequired(
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.Validation, "HTTPS is required", null, member, file, line);
    }

    /// <summary>WoD Events out of reach, or not configured for this host.</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Unavailable(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.ExternalUnavailable, message, null, member, file, line);
    }

    /// <summary>WoD Events refusing this service's access, which the caller's session cannot mend (502).</summary>
    /// <param name="message">The text the caller may read.</param>
    /// <param name="member">The creating member.</param>
    /// <param name="file">Its source file.</param>
    /// <param name="line">Its source line.</param>
    /// <returns>The error.</returns>
    public static AppError Upstream(
        string message,
        [CallerMemberName] string member = "",
        [CallerFilePath] string file = "",
        [CallerLineNumber] int line = 0)
    {
        return AppError.Of(AppErrorType.ExternalRejected, message, null, member, file, line);
    }
}
