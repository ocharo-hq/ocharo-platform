using System.Globalization;
using AwesomeAssertions;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke.Parsers;
using Xunit;
using static BrandWorkspace.Tests.E2E.SchemaMigrationTests;

namespace BrandWorkspace.Tests.E2E;

/// <summary><c>016</c> fills the addresses in committed batches: it can stop, goes on, and holds no save up.</summary>
public sealed class DesignSlugFillTests
{
    private const string Name = "016-design-slugs-and-release-activations";
    private const int Batch = 100;
    private const int Designs = 350;

    /// <summary>Holds the place of the design a save holds, inside the third batch.</summary>
    private const int Held = (2 * Batch) + 50;

    [Fact]
    public async Task RunStoppedAtAHeldDesign_ShouldKeepItsBatches_AndTheNextRunShouldGoOnFromThem()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        var organization = await SeedDesignsAsync(database.ConnectionString, dataSource);
        var fill = await RunUpToTheFillAsync(dataSource);
        await using var saver = await dataSource.OpenConnectionAsync();
        await using var save = await saver.BeginTransactionAsync();
        await RunAsync(saver, $"SELECT 1 FROM design_documents.documents WHERE id={Id(Held)} FOR UPDATE");

        var run = ExecuteAsync(dataSource, fill[0]);
        for (var attempt = 0; attempt < 200 && await FilledAsync(dataSource) < 299; attempt++) await Task.Delay(100);

        // Everything but the held design is free while the run waits for it.
        await using (var other = await dataSource.OpenConnectionAsync())
        {
            await RunAsync(other, "SET lock_timeout='500ms'");
            await RunAsync(other, $"SELECT 1 FROM design_documents.documents WHERE id<>{Id(Held)} FOR UPDATE");
        }
        await ExecuteAsync(dataSource, """
            SELECT pg_terminate_backend(pid) FROM pg_stat_activity
            WHERE query LIKE '%slug_fill%' AND pid<>pg_backend_pid()
            """);
        await ((Func<Task>)(() => run)).Should().ThrowAsync<NpgsqlException>();

        (await FilledAsync(dataSource)).Should().Be(299, "the committed batches stay");

        // A design behind the place the run reached is not read again: only the trigger may change it from now on.
        await save.CommitAsync();
        await ExecuteAsync(dataSource, $"UPDATE design_documents.documents SET slug='seen' WHERE id={Id(1)}");
        await SaveAsync(dataSource, organization, Held, 2, "saved-meanwhile");
        var resumed = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);

        resumed.Exit.Should().Be(0, resumed.Output + resumed.Error);
        (await AppliedLevelAsync(dataSource)).Should().Be(LatestLevel);
        (await SlugAsync(dataSource, 1)).Should().Be("seen", "the run goes on after the batches it committed");
        (await SlugAsync(dataSource, Held)).Should().Be("saved-meanwhile");
        (await SlugAsync(dataSource, Designs)).Should().Be($"season-{Designs}");
        (await FilledAsync(dataSource)).Should().Be(Designs);
        (await ScalarAsync(dataSource, "SELECT count(to_regclass('design_documents.slug_fill'))")).Should().Be(0);
    }

    [Fact]
    public async Task FillLongerThanTheClientWaits_ShouldFinish()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await SeedDesignsAsync(database.ConnectionString, dataSource);
        var fill = await RunUpToTheFillAsync(dataSource);
        await using var saver = await dataSource.OpenConnectionAsync();
        await using var save = await saver.BeginTransactionAsync();
        await RunAsync(saver, $"SELECT 1 FROM design_documents.documents WHERE id={Id(Held)} FOR UPDATE");
        var impatient = new NpgsqlConnectionStringBuilder(database.ConnectionString) { CommandTimeout = 3 };
        await using var client = NpgsqlDataSource.Create(impatient.ConnectionString);

        var run = ExecuteAsync(client, fill[0]);
        await Task.WhenAny(run, Task.Delay(TimeSpan.FromSeconds(8)));
        run.IsCompleted.Should().BeFalse($"the held design is still missing: {run.Exception}");
        await save.CommitAsync();
        await run;

        (await FilledAsync(dataSource)).Should().Be(Designs);
    }

    [Fact]
    public async Task RollbackStoppedAfterTheTrigger_ShouldLeaveNoStaleAddressToTheNextApply()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        var organization = await SeedDesignsAsync(database.ConnectionString, dataSource);
        var apply = await ScriptAsync($"Migrations/{Name}/Apply.sql");
        await RunStatementsAsync(dataSource, apply);
        // A stopped fill leaves its place behind too.
        await ExecuteAsync(dataSource, $"""
            CREATE TABLE design_documents.slug_fill(organization_id uuid NOT NULL, document_id uuid NOT NULL);
            INSERT INTO design_documents.slug_fill VALUES ('{organization}',{Id(Designs)});
            """);
        var statements = new SqlStatementParser().Parse(await ScriptAsync($"Migrations/{Name}/Rollback.sql")).ToList();
        var trigger = statements.FindIndex(statement => statement.Contains("DROP TRIGGER", StringComparison.Ordinal));
        foreach (var statement in statements.Take(trigger + 1)) await ExecuteAsync(dataSource, statement);
        await SaveAsync(dataSource, organization, 1, 2, "saved-without-the-trigger");
        await SaveAsync(dataSource, organization, 2, 2, null);

        await RunStatementsAsync(dataSource, apply);

        (await SlugAsync(dataSource, 1)).Should().Be("saved-without-the-trigger");
        (await SlugAsync(dataSource, 2)).Should().BeNull();
        (await FilledAsync(dataSource)).Should().Be(Designs - 1);
    }

    /// <summary>Runs every statement before the fill, as a run up to there does; answers the ones left.</summary>
    private static async Task<IReadOnlyList<string>> RunUpToTheFillAsync(NpgsqlDataSource dataSource)
    {
        var statements = new SqlStatementParser().Parse(await ScriptAsync($"Migrations/{Name}/Apply.sql")).ToList();
        var fill = statements.FindIndex(text => text.Contains("documents d SET slug", StringComparison.Ordinal));
        foreach (var statement in statements.Take(fill)) await ExecuteAsync(dataSource, statement);
        return statements[fill..];
    }

    /// <summary>Stores the designs an earlier release saved, numbered in the order the fill reads them.</summary>
    private static async Task<Guid> SeedDesignsAsync(string connection, NpgsqlDataSource dataSource)
    {
        await ApplyThroughAsync(connection, 15);
        var (organization, _) = await SeedAsync(dataSource);
        await ExecuteAsync(dataSource, $$"""
            BEGIN;
            INSERT INTO design_documents.documents(organization_id,id,kind,current_revision,created_at,updated_at)
                SELECT '{{organization}}',lpad(n::text,32,'0')::uuid,'catalogue',1,now(),now()
                FROM generate_series(1,{{Designs}}) n;
            INSERT INTO design_documents.revisions(
                organization_id,document_id,revision,title,snapshot,archived,saved_by,saved_at)
                SELECT '{{organization}}',lpad(n::text,32,'0')::uuid,1,'Season',
                    json_build_object('catalogue',json_build_object('slug','season-'||n)),false,'person',now()
                FROM generate_series(1,{{Designs}}) n;
            COMMIT;
            """);
        return organization;
    }

    /// <summary>Saves the next revision as the serving release does, which knows no address column.</summary>
    private static Task SaveAsync(
        NpgsqlDataSource dataSource,
        Guid organization,
        int design,
        int revision,
        string? slug) =>
        ExecuteAsync(dataSource, $"""
            BEGIN;
            INSERT INTO design_documents.revisions(
                organization_id,document_id,revision,title,snapshot,archived,saved_by,saved_at)
                VALUES ('{organization}',{Id(design)},{revision},'Season',
                    json_build_object('catalogue',json_build_object('slug',{(slug is null ? "null" : $"'{slug}'")})),
                    false,'person',now());
            UPDATE design_documents.documents SET current_revision={revision} WHERE id={Id(design)};
            COMMIT;
            """);

    private static string Id(int design) => $"'{design.ToString("D32", CultureInfo.InvariantCulture)}'::uuid";

    private static async Task<string?> SlugAsync(NpgsqlDataSource dataSource, int design)
    {
        await using var command =
            dataSource.CreateCommand($"SELECT slug FROM design_documents.documents WHERE id={Id(design)}");
        return await command.ExecuteScalarAsync() as string;
    }

    private static Task<long> FilledAsync(NpgsqlDataSource dataSource) =>
        ScalarAsync(dataSource, "SELECT count(*) FROM design_documents.documents WHERE slug IS NOT NULL");

    private static async Task<long> ScalarAsync(NpgsqlDataSource dataSource, string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    private static async Task RunAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync();
    }
}
