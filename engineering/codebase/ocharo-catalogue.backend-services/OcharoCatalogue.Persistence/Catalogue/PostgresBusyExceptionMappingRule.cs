using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Maps a save that lost to another one inside the database to the catalogue's busy conflict.</summary>
/// <remarks>The caller reloads and retries. Register it after the SDK's rule, whose conflict has no reason.</remarks>
public sealed class PostgresBusyExceptionMappingRule : IExceptionMappingRule
{
    private static readonly HashSet<string> BusyStates =
    [
        PostgresErrorCodes.SerializationFailure,
        PostgresErrorCodes.DeadlockDetected,
        PostgresErrorCodes.LockNotAvailable,
        PostgresErrorCodes.UniqueViolation,
    ];

    /// <inheritdoc />
    public AppError? TryMap(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
        {
            if (current is DbUpdateConcurrencyException
                || (current is PostgresException { SqlState: var state } && BusyStates.Contains(state)))
                return CatalogueErrors.Busy();
        }

        return null;
    }
}
