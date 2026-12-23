using System.Collections.Concurrent;
using System.Diagnostics;
using AwesomeAssertions;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke.Parsers;
using Xunit;
using static BrandWorkspace.Tests.E2E.SchemaMigrationTests;

namespace BrandWorkspace.Tests.E2E;

/// <summary><c>015</c> runs beside the serving release, finishes a stopped run and names every broken row.</summary>
public sealed class SchemaMigrationLockTests
{
    private const string Apply = "Migrations/015-query-indexes-and-commerce-checks/Apply.sql";

    /// <summary>Holds the foreign key whose step needs the profiles and the releases at once.</summary>
    private const string HeadKey = "profiles_active_release_fk";

    /// <summary>Holds the public read of a brand's active release, joined as the served release joins it.</summary>
    private const string PublicRead = """
        SELECT r.id FROM commerce.releases r
        JOIN commerce.profiles p ON p.organization_id=r.organization_id AND p.brand_id=r.brand_id
        WHERE p.public_slug='schema-fixture' AND r.id=p.active_release_id AND r.withdrawn_at IS NULL
        """;

    /// <summary>Holds the first of a withdrawal's two writes; the second clears the profile's head.</summary>
    private const string WithdrawRelease = """
        UPDATE commerce.releases SET withdrawn_at=now(), withdrawn_by='person', withdrawal_reason='Mistake'
        """;

    [Fact]
    public async Task OpenWritesAndPublicReads_ShouldNeitherDeadlockNorFail()
    {
        (bool Publish, int HeldFor)[] runs =
        [
            (false, 300), (true, 500), (false, 1000), (true, 1500), (false, 2000), (false, 6000), (true, 6000),
        ];
        await using var database = await StartDatabaseAsync();
        await using var server = NpgsqlDataSource.Create(database.ConnectionString);

        for (var run = 0; run < runs.Length; run++)
        {
            var (publish, heldFor) = runs[run];
            var name = $"the {(publish ? "publish" : "save")} held {heldFor} ms (run {run + 1})";
            await ExecuteAsync(server, $"CREATE DATABASE lock_{run}");
            var connection = new NpgsqlConnectionStringBuilder(database.ConnectionString) { Database = $"lock_{run}" }
                .ConnectionString;
            await ApplyThroughAsync(connection, 14);
            await using var dataSource = NpgsqlDataSource.Create(connection);
            var (organization, brand) = await SeedAsync(dataSource);

            await using var writer = await dataSource.OpenConnectionAsync();
            await using var write = await writer.BeginTransactionAsync();
            await using (var command = new NpgsqlCommand(Write(publish, organization, brand), writer, write))
                await command.ExecuteNonQueryAsync();

            var failed = new ConcurrentQueue<string>();
            var served = 0;
            var slowest = 0L;
            using var done = new CancellationTokenSource();
            var readers = Enumerable.Range(0, 3).Select(_ => Task.Run(async () =>
            {
                while (!done.IsCancellationRequested)
                {
                    var watch = Stopwatch.StartNew();
                    try
                    {
                        await using var read = dataSource.CreateCommand(PublicRead);
                        if (await read.ExecuteScalarAsync() is Guid) Interlocked.Increment(ref served);
                        else failed.Enqueue("no release");
                    }
                    catch (PostgresException exception) { failed.Enqueue(exception.SqlState); }
                    InterlockedMax(ref slowest, watch.ElapsedMilliseconds);
                    await Task.Delay(20);
                }
            })).ToArray();

            var migrate = Task.Run(() => DeskTestHost.MigrateAsync(connection, deployed: true));
            // The run meets a publish at the releases' index and a save at the head key.
            var meets = publish ? "releases_brand_release_key" : HeadKey;
            while (!migrate.IsCompleted && !await RunningAsync(dataSource, meets)) await Task.Delay(20);
            await Task.Delay(heldFor);
            await write.CommitAsync();
            var result = await migrate;
            await done.CancelAsync();
            await Task.WhenAll(readers);

            result.Exit.Should().Be(0, $"{name}: {result.Output}{result.Error}");
            failed.Should().BeEmpty(name);
            served.Should().BePositive(name);
            slowest.Should().BeLessThan(4000, $"reads stay open beside {name}");
            (await AppliedLevelAsync(dataSource)).Should().Be(LatestLevel, name);
            await AssertFinishedAsync(dataSource);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task WithdrawalAcrossTheHeadKey_ShouldCommit_AndTheRunShouldFinish(bool besideASave)
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 14);
        await SeedAsync(dataSource);
        // Everything before the key is in place, so the run meets the withdrawal exactly there.
        foreach (var statement in new SqlStatementParser().Parse(await ScriptAsync(Apply))
            .TakeWhile(statement => !statement.Contains(HeadKey, StringComparison.Ordinal)))
            await ExecuteAsync(dataSource, statement);
        await using var saver = await dataSource.OpenConnectionAsync();
        await using var save = await saver.BeginTransactionAsync();
        if (besideASave) await WriteAsync(saver, "UPDATE commerce.profiles SET updated_at=now()");
        await using var person = await dataSource.OpenConnectionAsync();
        await using var withdrawal = await person.BeginTransactionAsync();
        if (!besideASave) await WriteAsync(person, WithdrawRelease);

        var migrate = Task.Run(() => DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true));
        while (!migrate.IsCompleted && !await RunningAsync(dataSource, HeadKey)) await Task.Delay(20);
        await Task.Delay(200);
        if (besideASave) await WriteAsync(person, WithdrawRelease);
        var head = WriteAsync(person, "UPDATE commerce.profiles SET active_release_id=NULL");
        await Task.Delay(200);
        await save.CommitAsync();
        await head;
        await withdrawal.CommitAsync();
        var result = await migrate;

        result.Exit.Should().Be(0, result.Output + result.Error);
        (await AppliedLevelAsync(dataSource)).Should().Be(LatestLevel);
        await AssertFinishedAsync(dataSource);
    }

    [Fact]
    public async Task StoppedRun_ShouldRebuildInvalidIndexesAndValidateTheRest()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 14);
        await SeedAsync(dataSource);
        // Stops before the first VALIDATE, then leaves two indexes as an interrupted build does, one of them outdated.
        foreach (var statement in new SqlStatementParser().Parse(await ScriptAsync(Apply))
            .TakeWhile(statement => !statement.Contains("VALIDATE CONSTRAINT", StringComparison.Ordinal)))
            await ExecuteAsync(dataSource, statement);
        await ExecuteAsync(dataSource, """
            DROP INDEX sourcing.contact_routes_by_person;
            CREATE INDEX contact_routes_by_person ON sourcing.contact_routes(id);
            UPDATE pg_index SET indisvalid=false
                WHERE indexrelid IN ('sourcing.contact_routes_by_person'::regclass,
                    'sourcing.media_by_received'::regclass);
            """);

        var migrate = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);

        migrate.Exit.Should().Be(0, migrate.Output + migrate.Error);
        await AssertFinishedAsync(dataSource);
        await using var definition = dataSource.CreateCommand(
            "SELECT pg_get_indexdef('sourcing.contact_routes_by_person'::regclass)");
        ((string)(await definition.ExecuteScalarAsync())!).Should().Contain("(organization_id, person_id)");
    }

    [Fact]
    public async Task EveryKindOfBrokenRow_ShouldStopTheRunAndNameItsRule()
    {
        const string slug = "commerce.profiles.public_slug not a slug of 1-100 characters";
        const string withdrawal =
            "commerce.releases withdrawal without its time, person and reason of 1-1000 characters";
        const string restored = """
            UPDATE commerce.profiles SET public_slug='schema-fixture', current_revision=1,
                active_release_id=(SELECT id FROM commerce.releases);
            UPDATE commerce.revisions SET snapshot='{}';
            UPDATE commerce.releases SET snapshot='{}', note='First', withdrawn_at=NULL, withdrawn_by=NULL,
                withdrawal_reason=NULL;
            UPDATE commerce.creative_imports SET snapshot='{}';
            """;
        (string Break, string Rule)[] cases =
        [
            (@"UPDATE commerce.profiles SET public_slug=E'schema-fixture\n'", slug),
            ("UPDATE commerce.profiles SET public_slug=repeat('a',101)", slug),
            ("UPDATE commerce.profiles SET current_revision=0", "commerce.profiles.current_revision below 1"),
            ("UPDATE commerce.profiles SET active_release_id=gen_random_uuid()",
                "commerce.profiles.active_release_id without a release of its brand"),
            ("UPDATE commerce.revisions SET snapshot='[]'",
                "commerce.revisions revision below 1 or snapshot not an object"),
            ("UPDATE commerce.releases SET snapshot='null'",
                "commerce.releases revision below 1 or snapshot not an object"),
            ("UPDATE commerce.releases SET note=repeat('n',1001)", "commerce.releases.note not 1-1000 characters"),
            ("UPDATE commerce.releases SET withdrawn_at=now(), withdrawn_by='person'", withdrawal),
            ("UPDATE commerce.releases SET withdrawn_at=now(), withdrawn_by='person', withdrawal_reason=''",
                withdrawal),
            ("UPDATE commerce.releases SET withdrawal_reason='Mistake'", withdrawal),
            ("UPDATE commerce.creative_imports SET snapshot='1'", "commerce.creative_imports.snapshot not an object"),
        ];
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 14);
        await SeedAsync(dataSource);

        foreach (var (broken, rule) in cases)
        {
            await ExecuteAsync(dataSource, broken);

            var migrate = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);

            migrate.Exit.Should().NotBe(0, broken);
            (migrate.Output + migrate.Error).Should().Contain($"{rule} (1 rows)", broken);
            (await AppliedLevelAsync(dataSource)).Should().Be(14, broken);
            (await ExistingIndexesAsync(dataSource)).Should().BeEmpty(broken);
            (await ExistingConstraintsAsync(dataSource)).Should().BeEmpty(broken);
            await ExecuteAsync(dataSource, restored);
        }

        var fixedRows = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);
        fixedRows.Exit.Should().Be(0, fixedRows.Output + fixedRows.Error);
    }

    /// <summary>Writes what a save or a publish holds open: the profile, then the new revision or release.</summary>
    private static string Write(bool publish, Guid organization, Guid brand)
    {
        if (!publish)
        {
            return $"""
                UPDATE commerce.profiles SET current_revision=2 WHERE brand_id='{brand}';
                INSERT INTO commerce.revisions(organization_id,brand_id,revision,snapshot,actor,created_at)
                    VALUES ('{organization}','{brand}',2,jsonb_build_object(),'person',now());
                """;
        }
        var release = Guid.NewGuid();
        return $"""
            UPDATE commerce.profiles SET active_release_id='{release}' WHERE brand_id='{brand}';
            INSERT INTO commerce.releases(id,organization_id,brand_id,revision,source_revision,snapshot,note,actor,
                published_at)
                VALUES ('{release}','{organization}','{brand}',2,1,jsonb_build_object(),'Second','person',now());
            """;
    }

    /// <summary>Tells whether a statement naming the text is running, waiting included.</summary>
    private static async Task<bool> RunningAsync(NpgsqlDataSource dataSource, string text)
    {
        await using var command = dataSource.CreateCommand($"""
            SELECT count(*) FROM pg_stat_activity
            WHERE datname=current_database() AND state='active' AND pid<>pg_backend_pid() AND query LIKE '%{text}%'
            """);
        return (long)(await command.ExecuteScalarAsync())! > 0;
    }

    private static async Task WriteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }

    private static async Task AssertFinishedAsync(NpgsqlDataSource dataSource)
    {
        (await ExistingIndexesAsync(dataSource)).Should().BeEquivalentTo(Indexes);
        (await ExistingConstraintsAsync(dataSource)).Should().BeEquivalentTo(Constraints);
        await using var unfinished = dataSource.CreateCommand("""
            SELECT (SELECT count(*) FROM pg_index WHERE NOT indisvalid)
                + (SELECT count(*) FROM pg_constraint WHERE NOT convalidated)
            """);
        ((long)(await unfinished.ExecuteScalarAsync())!).Should().Be(0, "every index is valid and every check ran");
    }

    private static void InterlockedMax(ref long target, long value)
    {
        long seen;
        while (value > (seen = Interlocked.Read(ref target))
            && Interlocked.CompareExchange(ref target, value, seen) != seen)
        {
        }
    }
}
