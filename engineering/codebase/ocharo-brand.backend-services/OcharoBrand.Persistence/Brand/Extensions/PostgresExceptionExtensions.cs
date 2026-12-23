using Npgsql;

namespace OcharoBrand.Persistence.Brand.Extensions;

/// <summary>Provides the PostgreSQL error behind an EF Core failure.</summary>
public static class PostgresExceptionExtensions
{
    /// <summary>Gets the SQLSTATE of the first PostgreSQL error in the chain; EF Core may wrap it twice.</summary>
    public static string? GetSqlState(this Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
            if (current is PostgresException postgres) return postgres.SqlState;
        return null;
    }
}
