using Npgsql;
using OcharoEvents.Persistence;

namespace OcharoEvents.Tests.E2E;

/// <summary>Migration 004 counts each set's saves; its scripts run twice each way, rows kept.</summary>
public sealed class EventsFiltersRevisionMigrationTests
{
    private const string Migration = "004-user-events-filters-revision";
    private const string Table = "ocharo_events.user_events_filters";

    [Fact]
    public async Task RollbackAndApply_ShouldEachRunTwice_AndStartEveryKeptRowAtRevisionOne()
    {
        await using var database = NpgsqlDataSource.Create(await EventsTestDatabase.CreateAsync());

        await RunAsync(database, "Rollback.sql");
        await RunAsync(database, "Rollback.sql");
        await SaveAsTheRunningReleaseAsync(database, """{"cities":["Tashkent"]}""");

        await RunAsync(database, "Apply.sql");
        await RunAsync(database, "Apply.sql");

        (await RevisionAsync(database)).Should().Be(1);

        await RunAsync(database, "Rollback.sql");
        await using var kept = database.CreateCommand($"SELECT filters->'cities'->>0 FROM {Table}");
        (await kept.ExecuteScalarAsync()).Should().Be("Tashkent");
    }

    [Fact]
    public async Task TheRunningRelease_ShouldStillSave_OnceTheColumnIsThere()
    {
        await using var database = NpgsqlDataSource.Create(await EventsTestDatabase.CreateAsync());

        await SaveAsTheRunningReleaseAsync(database, """{"cities":["Tashkent"]}""");
        await SaveAsTheRunningReleaseAsync(database, """{"cities":["Bukhara"]}""");

        (await RevisionAsync(database)).Should().Be(1);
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

    /// <summary>The write of the release that knows no revision, still running while this one rolls out.</summary>
    private static async Task SaveAsTheRunningReleaseAsync(NpgsqlDataSource database, string filters)
    {
        await using var command = database.CreateCommand(
            $"INSERT INTO {Table} (user_id, organization_id, filters, updated_at_utc) VALUES ('owner-sub', $1, $2::jsonb, now()) "
            + "ON CONFLICT (user_id, organization_id) DO UPDATE SET filters = EXCLUDED.filters, "
            + "updated_at_utc = EXCLUDED.updated_at_utc");
        command.Parameters.AddWithValue(EventsTestIdentity.Organization);
        command.Parameters.AddWithValue(filters);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task<long> RevisionAsync(NpgsqlDataSource database)
    {
        await using var command = database.CreateCommand($"SELECT revision FROM {Table}");
        return (long)(await command.ExecuteScalarAsync())!;
    }
}
