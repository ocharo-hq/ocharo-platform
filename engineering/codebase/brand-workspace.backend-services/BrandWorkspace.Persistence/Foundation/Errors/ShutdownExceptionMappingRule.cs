using Npgsql;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace BrandWorkspace.Persistence.Foundation.Errors;

/// <summary>Maps a connection PostgreSQL ended by stopping or crashing to an unavailable dependency.</summary>
/// <remarks>The SDK's database rule leaves <c>57P01</c> and <c>57P02</c> unmapped, so they would answer 500.</remarks>
public sealed class ShutdownExceptionMappingRule : IExceptionMappingRule
{
    /// <inheritdoc />
    public AppError? TryMap(Exception exception) =>
        exception is PostgresException
        {
            SqlState: PostgresErrorCodes.AdminShutdown or PostgresErrorCodes.CrashShutdown,
        }
            ? AppError.FromException(
                AppErrorType.ExternalUnavailable,
                ErrorMessageConstants.For(AppErrorType.ExternalUnavailable),
                exception)
            : null;
}
