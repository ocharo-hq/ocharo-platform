using Npgsql;
using OcharoBrand.Persistence;
using OcharoBrand.Tests.Support;

namespace OcharoBrand.Tests.Integration;

/// <summary>Migration 002 over a filled 0.3.46 store: reruns both ways, names what stops it, discloses.</summary>
public sealed class BrandMigrationTests : IAsyncLifetime
{
    private const string Baseline = "001-baseline";
    private const string Windows = "002-disclosure-actors-windows";

    private NpgsqlDataSource dataSource = null!;

    public async Task InitializeAsync()
    {
        dataSource = NpgsqlDataSource.Create(await BrandTestDatabase.CreateUnmigratedAsync());
        await ExecuteAsync("CREATE SCHEMA brand");
        await RunAsync(Baseline, "Apply");
    }

    public async Task DisposeAsync() => await dataSource.DisposeAsync();

    [Fact]
    public async Task Migrations_ShouldKeepEveryRow_WhenRunTwiceInEachDirection()
    {
        await FillAsync();
        var before = await ShapeAsync();

        foreach (var script in new[] { "Apply", "Apply", "Rollback", "Rollback" })
            await RunAsync(Windows, script);
        var after = await ShapeAsync();
        await RunAsync(Windows, "Apply");

        after.Should().Be(before);
        (await ScalarAsync<string>("SELECT string_agg(id || ':' || status || ':' || revision, ',' ORDER BY id) FROM brand.appearances"))
            .Should().Be("future:scheduled:1,gone:cancelled:1,started:scheduled:1");
        (await ScalarAsync<string>("SELECT data_type FROM information_schema.columns WHERE table_schema = 'brand' AND table_name = 'appearances' AND column_name = 'status'"))
            .Should().Be("text");
    }

    [Fact]
    public async Task Apply_ShouldDiscloseReleasedAndStartedImagesOnly()
    {
        await FillAsync();

        await RunAsync(Windows, "Apply");

        (await ScalarAsync<string>("SELECT string_agg(sha256, ',' ORDER BY sha256) FROM brand.media_blobs WHERE disclosed_at IS NOT NULL"))
            .Should().Be("released,started");
        (await ScalarAsync<bool>("SELECT disclosed_at = '2026-09-12T08:30:00Z' FROM brand.media_blobs WHERE sha256 = 'released'")).Should().BeTrue();
    }

    [Fact]
    public async Task Apply_ShouldStopNamingEachPairAndChangeNothing_WhenScheduledAppearancesOverlap()
    {
        await AppearanceAsync("a1", "Navro‘z", "2027-03-20", "2027-03-25", "scheduled");
        await AppearanceAsync("b2", "Spring sale", "2027-03-24", "2027-03-30", "scheduled");
        await AppearanceAsync("c3", "Dropped", "2027-03-20", "2027-03-30", "cancelled");

        var refused = await Record.ExceptionAsync(() => RunAsync(Windows, "Apply"));
        var untouched = await ScalarAsync<long>("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'brand' AND column_name = 'disclosed_at'");
        await ExecuteAsync("UPDATE brand.appearances SET status = 'cancelled' WHERE id = 'b2'");
        await RunAsync(Windows, "Apply");

        refused.Should().BeOfType<PostgresException>().Which.MessageText.Should()
            .Contain("\"Navro‘z\" (a1) and \"Spring sale\" (b2)").And.NotContain("Dropped");
        untouched.Should().Be(0);
    }

    [Fact]
    public async Task Apply_ShouldStopNamingTheRuleAndChangeNothing_WhenAStatusIsUnknown()
    {
        await AppearanceAsync("a1", "Odd", "2027-03-20", "2027-03-25", "paused");

        var refused = await Record.ExceptionAsync(() => RunAsync(Windows, "Apply"));

        refused.Should().BeOfType<PostgresException>().Which.ConstraintName.Should().Be("ck_appearances_status");
        (await ScalarAsync<long>("SELECT count(*) FROM information_schema.columns WHERE table_schema = 'brand' AND column_name = 'disclosed_at'")).Should().Be(0);
    }

    [Theory]
    [InlineData("INSERT INTO brand.appearances (id, starts_at, ends_at, status, json) VALUES ('x', '2027-01-02', '2027-01-01', 'scheduled', '{}')", "ck_appearances_window")]
    [InlineData("INSERT INTO brand.appearances (id, starts_at, ends_at, status, json) VALUES ('x', '2027-01-01', '2027-01-02', 'paused', '{}')", "ck_appearances_status")]
    [InlineData("INSERT INTO brand.consumers (app, last_seen_at, last_release, last_path) VALUES (repeat('a', 41), now(), 1, '/')", "ck_consumers_app")]
    [InlineData("INSERT INTO brand.logo_versions (id, slot, sha256, uploaded_at, json) VALUES ('x', 'banner', 's', now(), '{}')", "ck_logo_versions_slot")]
    [InlineData("INSERT INTO brand.draft_revisions (id, revision, saved_at, summary, json) VALUES (gen_random_uuid(), 1, now(), repeat('a', 201), '{}')", "ck_draft_revisions_summary")]
    public async Task Bounds_ShouldRefuseARow_WhenItBreaksOne(string insert, string constraint)
    {
        await RunAsync(Windows, "Apply");

        var refused = await Record.ExceptionAsync(() => ExecuteAsync(insert));

        refused.Should().BeOfType<PostgresException>().Which.ConstraintName.Should().Be(constraint);
    }

    [Fact]
    public async Task Windows_ShouldRefuseASecondScheduledRow_WhenItSharesADay()
    {
        await RunAsync(Windows, "Apply");
        await AppearanceAsync("a1", "First", "2027-03-20", "2027-03-25", "scheduled");
        await AppearanceAsync("b2", "Next", "2027-03-25", "2027-03-27", "scheduled");

        var refused = await Record.ExceptionAsync(() => AppearanceAsync("c3", "Clash", "2027-03-24", "2027-03-26", "scheduled"));

        refused.Should().BeOfType<PostgresException>().Which.ConstraintName.Should().Be("ex_appearances_scheduled_window");
    }

    /// <summary>One release, one logo per image, and a started, a future and a cancelled appearance.</summary>
    private async Task FillAsync()
    {
        foreach (var sha in new[] { "released", "started", "future", "gone", "draft" })
        {
            await ExecuteAsync($"INSERT INTO brand.media_blobs (sha256, content_type, byte_length, blob_path, stored_at) VALUES ('{sha}', 'image/png', 1, '', now())");
            await ExecuteAsync($"INSERT INTO brand.logo_versions (id, slot, sha256, uploaded_at, json) VALUES ('v-{sha}', 'master', '{sha}', now(), '{{}}')");
        }

        await ExecuteAsync("""INSERT INTO brand.releases (version, published_at, json) VALUES (1, '2026-09-12T08:30:00Z', '{"version":1,"logos":{"master":{"id":"v-released","sha256":"released"}}}')""");
        await AppearanceAsync("started", "Started", "2026-10-01", "2026-10-02", "scheduled", "v-started");
        await AppearanceAsync("future", "Future", "2999-01-01", "2999-01-02", "scheduled", "v-future");
        await AppearanceAsync("gone", "Gone", "2026-10-01", "2026-10-02", "cancelled", "v-gone");
    }

    private Task AppearanceAsync(string id, string name, string startsAt, string endsAt, string status, string? version = null) => ExecuteAsync(
        $$"""
        INSERT INTO brand.appearances (id, starts_at, ends_at, status, json) VALUES ('{{id}}', '{{startsAt}}', '{{endsAt}}', '{{status}}',
            '{"name":"{{name}}","overrides":{{(version is null ? "{}" : $$"""{"master":"{{version}}"}""")}}}')
        """);

    /// <summary>Every column and constraint of the schema, so a rollback is compared with where it started.</summary>
    private Task<string> ShapeAsync() => ScalarAsync<string>(
        """
        SELECT (SELECT string_agg(table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable, E'\n' ORDER BY table_name, column_name)
                FROM information_schema.columns WHERE table_schema = 'brand')
            || (SELECT string_agg(conname || ' ' || pg_get_constraintdef(oid), E'\n' ORDER BY conname) FROM pg_constraint WHERE connamespace = 'brand'::regnamespace)
        """);

    private async Task RunAsync(string migration, string script)
    {
        var resource = $"{BrandDatabaseConstants.MigrationResourcePrefix}{migration}/{script}.sql";
        await using var stream = typeof(OcharoBrandDbContext).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"No migration script {resource}.");
        using var reader = new StreamReader(stream);
        var sql = (await reader.ReadToEndAsync()).Replace("{{schema}}", BrandDatabaseConstants.Schema, StringComparison.Ordinal);
        await using var connection = await dataSource.OpenConnectionAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        await command.ExecuteNonQueryAsync();
        await transaction.CommitAsync();
    }

    private async Task ExecuteAsync(string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    private async Task<T> ScalarAsync<T>(string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        return (T)(await command.ExecuteScalarAsync())!;
    }
}
