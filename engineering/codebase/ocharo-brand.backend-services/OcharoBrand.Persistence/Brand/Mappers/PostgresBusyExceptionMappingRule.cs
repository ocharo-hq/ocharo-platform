using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Persistence.Brand.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoBrand.Persistence.Brand.Mappers;

/// <summary>Maps a write that lost to a concurrent one — a stale revision, a key another request took first, a deadlock, a
/// serialization failure or a lock not granted — to <see cref="BrandErrors.Busy"/>, the conflict the editor retries, as the
/// SQLite lock answered before.</summary>
public sealed class PostgresBusyExceptionMappingRule : IExceptionMappingRule
{
    /// <inheritdoc />
    public AppError? TryMap(Exception exception)
    {
        return exception is DbUpdateConcurrencyException || IsBusy(exception.GetSqlState()) ? BrandErrors.Busy() : null;
    }

    private static bool IsBusy(string? sqlState) => sqlState is
        PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected
        or PostgresErrorCodes.LockNotAvailable;
}
