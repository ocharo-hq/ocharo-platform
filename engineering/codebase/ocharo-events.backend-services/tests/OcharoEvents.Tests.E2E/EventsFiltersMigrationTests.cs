using Npgsql;
using OcharoEvents.Persistence;

namespace OcharoEvents.Tests.E2E;

/// <summary>Migration 003 bounds the saved filters' columns; its scripts run twice each way, rows kept.</summary>
public sealed class EventsFiltersMigrationTests
{
    private const string Migration = "003-user-events-filters-bounds";
    private const string Table = "ocharo_events.user_events_filters";

    [Fact]
    public async Task TheSet_ShouldBoundTheSubject_AndHoldTheFiltersToAnObject()
    {
        await using var database = NpgsqlDataSource.Create(await EventsTestDatabase.CreateAsync());

        await InsertAsync(database, new string('s', 255), "{}");

        (await RefusalAsync(database, new string('s', 256), "{}"))
            .Should().Be(PostgresErrorCodes.StringDataRightTruncation);
        (await RefusalAsync(database, "array", "[]")).Should().Be(PostgresErrorCodes.CheckViolation);
        (await RefusalAsync(database, "text", "\"cities\"")).Should().Be(PostgresErrorCodes.CheckViolation);
    }

    [Fact]
    public async Task RollbackAndApply_ShouldEachRunTwice_AndKeepTheSavedRows()
    {
        await using var database = NpgsqlDataSource.Create(await EventsTestDatabase.CreateAsync());

        await RunAsync(database, "Rollback.sql");
        await RunAsync(database, "Rollback.sql");
        (await ColumnTypeAsync(database)).Should().Be("text");
        await InsertAsync(database, "owner-sub", """{"cities":["Tashkent"]}""");

        await RunAsync(database, "Apply.sql");
        await RunAsync(database, "Apply.sql");

        (await ColumnTypeAsync(database)).Should().Be("character varying(255)");
        (await RefusalAsync(database, "array", "[]")).Should().Be(PostgresErrorCodes.CheckViolation);
        await using var kept = database.CreateCommand(
            $"SELECT filters->'cities'->>0 FROM {Table} WHERE user_id = 'owner-sub'");
        (await kept.ExecuteScalarAsync()).Should().Be("Tashkent");

        await RunAsync(database, "Rollback.sql");
        await InsertAsync(database, new string('s', 256), "[]");
    }

    private static async Task RunAsync(NpgsqlDataSource database, string script)
    {
        var name = $"{EventsDatabaseConstants.MigrationResourcePrefix}{Migration}/{script}";
        await using var stream = typeof(OcharoEventsDbContext).Assembly.GetManifestResourceStream(name)!;
        using var reader = new StreamReader(stream);
        var sql = (await reader.ReadToEndAsync()).Replace(
            "{{schema}}", EventsDatabaseConstants.Schema, StringComparison.Ordinal);
        await using var command = database.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task InsertAsync(NpgsqlDataSource database, string userId, string filters)
    {
        await using var command = database.CreateCommand(
            $"INSERT INTO {Table} (user_id, organization_id, filters, updated_at_utc) "
            + "VALUES ($1, $2, $3::jsonb, now())");
        command.Parameters.AddWithValue(userId);
        command.Parameters.AddWithValue(EventsTestIdentity.Organization);
        command.Parameters.AddWithValue(filters);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<string> RefusalAsync(NpgsqlDataSource database, string userId, string filters)
    {
        var insert = () => InsertAsync(database, userId, filters);

        return (await insert.Should().ThrowAsync<PostgresException>()).Which.SqlState;
    }

    private static async Task<string?> ColumnTypeAsync(NpgsqlDataSource database)
    {
        await using var command = database.CreateCommand(
            "SELECT format_type(atttypid, atttypmod) FROM pg_attribute "
            + $"WHERE attrelid = '{Table}'::regclass AND attname = 'user_id'");
        return (string?)await command.ExecuteScalarAsync();
    }
}
