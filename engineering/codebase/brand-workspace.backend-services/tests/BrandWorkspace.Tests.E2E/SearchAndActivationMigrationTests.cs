using System.Diagnostics;
using AwesomeAssertions;
using Npgsql;
using Xunit;
using static BrandWorkspace.Tests.E2E.SchemaMigrationTests;

namespace BrandWorkspace.Tests.E2E;

/// <summary><c>016</c> fills the addresses of saved designs beside the serving release and records activations.</summary>
public sealed class SearchAndActivationMigrationTests
{
    private const string Name = "016-design-slugs-and-release-activations";

    [Fact]
    public async Task FilledDatabase_ShouldKnowTheAddressOfEveryCatalogue_AndFollowTheServingRelease()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 15);
        var (organization, _) = await SeedAsync(dataSource);
        var named = await SaveAsync(dataSource, organization, "catalogue", Snapshot("first"), Snapshot("second"));
        var plain = await SaveAsync(dataSource, organization, "catalogue", """{"pages":[]}""");
        var odd = await SaveAsync(dataSource, organization, "catalogue", """{"catalogue":[7]}""");
        var card = await SaveAsync(dataSource, organization, "business-card", """{"catalogue":3}""");

        await MigrateAsync(database.ConnectionString);

        (await SlugAsync(dataSource, named)).Should().Be("second", "the current revision counts");
        (await SlugAsync(dataSource, plain)).Should().BeNull();
        (await SlugAsync(dataSource, odd)).Should().BeNull();
        (await SlugAsync(dataSource, card)).Should().BeNull();

        // The release that serves until the switch knows no such column; the trigger keeps it right.
        await SaveNextAsync(dataSource, organization, named, 3, Snapshot("third"));
        var created = await SaveAsync(dataSource, organization, "catalogue", Snapshot("fresh"));
        (await SlugAsync(dataSource, named)).Should().Be("third");
        (await SlugAsync(dataSource, created)).Should().Be("fresh");
        await SaveNextAsync(dataSource, organization, named, 4, """{"pages":[]}""");
        (await SlugAsync(dataSource, named)).Should().BeNull();
    }

    [Fact]
    public async Task OpenWrites_ShouldHoldUpNoPublicRead_AndTheRunShouldFinish()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 15);
        var (organization, _) = await SeedAsync(dataSource);
        var design = await SaveAsync(dataSource, organization, "catalogue", Snapshot("before"));
        await using var writer = await dataSource.OpenConnectionAsync();
        await using var write = await writer.BeginTransactionAsync();
        await using (var publish = new NpgsqlCommand("UPDATE commerce.releases SET note='Edited'", writer, write))
            await publish.ExecuteNonQueryAsync();

        var migrate = Task.Run(() => DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true));
        var slowest = 0L;
        var held = Stopwatch.StartNew();
        while (held.ElapsedMilliseconds < 3000)
        {
            var watch = Stopwatch.StartNew();
            await ExecuteAsync(dataSource, "SELECT count(*) FROM commerce.releases WHERE withdrawn_at IS NULL");
            slowest = Math.Max(slowest, watch.ElapsedMilliseconds);
            await Task.Delay(20);
        }
        (await AppliedLevelAsync(dataSource)).Should().Be(15, "the publish still holds the releases");
        await write.CommitAsync();
        var result = await migrate;

        result.Exit.Should().Be(0, result.Output + result.Error);
        slowest.Should().BeLessThan(1000, "a read never queues behind the waiting step");
        (await SlugAsync(dataSource, design)).Should().Be("before");
    }

    [Fact]
    public async Task ActivationRecord_ShouldNameBothItsPersonAndItsTime_OrNeither()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 15);
        await SeedAsync(dataSource);
        await MigrateAsync(database.ConnectionString);

        var half = () => ExecuteAsync(dataSource, "UPDATE commerce.releases SET activated_by='person'");
        (await half.Should().ThrowAsync<PostgresException>()).Which.ConstraintName
            .Should().Be("releases_activation_check");
        await ExecuteAsync(
            dataSource,
            "UPDATE commerce.releases SET activated_by='person', activated_at=now(), note='Kept'");
    }

    [Fact]
    public async Task Scripts_ShouldSucceedWhenRunTwice()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 16);
        var (organization, _) = await SeedAsync(dataSource);
        var design = await SaveAsync(dataSource, organization, "catalogue", Snapshot("kept"));
        var apply = await ScriptAsync($"Migrations/{Name}/Apply.sql");
        var rollback = await ScriptAsync($"Migrations/{Name}/Rollback.sql");

        await RunStatementsAsync(dataSource, apply);
        (await SlugAsync(dataSource, design)).Should().Be("kept");
        await RunStatementsAsync(dataSource, rollback);
        await RunStatementsAsync(dataSource, rollback);
        await SaveNextAsync(dataSource, organization, design, 2, Snapshot("without the column"));
        await RunStatementsAsync(dataSource, apply);
        (await SlugAsync(dataSource, design)).Should().Be("without the column");
    }

    private static string Snapshot(string slug) => $$$"""{"catalogue":{"slug":"{{{slug}}}"}}""";

    private static async Task MigrateAsync(string connection)
    {
        var migrate = await DeskTestHost.MigrateAsync(connection, deployed: true);
        migrate.Exit.Should().Be(0, migrate.Output + migrate.Error);
    }

    /// <summary>Stores a document with these revisions, as the release before this migration writes them.</summary>
    private static async Task<Guid> SaveAsync(
        NpgsqlDataSource dataSource,
        Guid organization,
        string kind,
        params string[] snapshots)
    {
        var design = Guid.NewGuid();
        await ExecuteAsync(dataSource, $"""
            BEGIN;
            INSERT INTO design_documents.documents(organization_id,id,kind,current_revision,created_at,updated_at)
                VALUES ('{organization}','{design}','{kind}',1,now(),now());
            {Revision(organization, design, 1, snapshots[0])}
            COMMIT;
            """);
        for (var revision = 2; revision <= snapshots.Length; revision++)
            await SaveNextAsync(dataSource, organization, design, revision, snapshots[revision - 1]);
        return design;
    }

    private static Task SaveNextAsync(
        NpgsqlDataSource dataSource,
        Guid organization,
        Guid design,
        int revision,
        string snapshot) =>
        ExecuteAsync(dataSource, $"""
            BEGIN;
            {Revision(organization, design, revision, snapshot)}
            UPDATE design_documents.documents SET current_revision={revision}, updated_at=now()
                WHERE organization_id='{organization}' AND id='{design}';
            COMMIT;
            """);

    private static string Revision(Guid organization, Guid design, int revision, string snapshot) => $"""
        INSERT INTO design_documents.revisions(
            organization_id,document_id,revision,title,snapshot,archived,saved_by,saved_at)
            VALUES ('{organization}','{design}',{revision},'Season','{snapshot}'::json,false,'person',now());
        """;

    private static async Task<string?> SlugAsync(NpgsqlDataSource dataSource, Guid design)
    {
        await using var command = dataSource.CreateCommand("SELECT slug FROM design_documents.documents WHERE id=$1");
        command.Parameters.AddWithValue(design);
        return await command.ExecuteScalarAsync() as string;
    }
}
