using System.Data.Common;
using AwesomeAssertions;
using BrandWorkspace.Persistence.Foundation.Repositories;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Testcontainers.PostgreSql;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke;
using WoD.Sdk.Beta.Be.Data.Migrations.Bespoke.Parsers;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Testing.Containers.Postgres;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>Every migration applies and rolls back, and <c>015</c> takes a filled 014 database or nothing.</summary>
public sealed class SchemaMigrationTests
{
    /// <summary>Holds the level a whole run reaches.</summary>
    internal const int LatestLevel = 16;

    private const string Bounds = "015-query-indexes-and-commerce-checks";

    internal static readonly string[] Indexes =
    [
        "sourcing.media_by_received", "sourcing.contact_routes_by_person", "commerce.creative_imports_by_brand",
        "preparation.drafts_by_updated", "commerce.releases_brand_release_key",
    ];

    internal static readonly string[] Constraints =
    [
        "profiles_active_release_fk", "releases_brand_release_key", "profiles_current_revision_check",
        "profiles_public_slug_check", "revisions_revision_check", "revisions_snapshot_check", "releases_revision_check",
        "releases_snapshot_check", "releases_note_check", "releases_withdrawal_check",
        "creative_imports_snapshot_check",
    ];

    [Fact]
    public async Task DatabaseAt014WithRows_ShouldTakeTheIndexesAndBounds()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 14);
        var rows = await SeedAsync(dataSource);

        var migrate = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);

        migrate.Exit.Should().Be(0, migrate.Output + migrate.Error);
        (await AppliedLevelAsync(dataSource)).Should().Be(LatestLevel);
        (await ExistingIndexesAsync(dataSource)).Should().BeEquivalentTo(Indexes);
        (await ExistingConstraintsAsync(dataSource)).Should().BeEquivalentTo(Constraints);

        (await RefusalAsync(dataSource, "UPDATE commerce.profiles SET public_slug='Not A Slug'"))
            .Should().Be(("23514", "profiles_public_slug_check"));
        (await RefusalAsync(dataSource, "UPDATE commerce.profiles SET current_revision=0"))
            .Should().Be(("23514", "profiles_current_revision_check"));
        (await RefusalAsync(dataSource, "UPDATE commerce.releases SET note=''"))
            .Should().Be(("23514", "releases_note_check"));
        (await RefusalAsync(dataSource, "UPDATE commerce.releases SET withdrawn_at=now()"))
            .Should().Be(("23514", "releases_withdrawal_check"));
        (await RefusalAsync(dataSource, "UPDATE commerce.profiles SET active_release_id=gen_random_uuid()"))
            .Should().Be(("23503", "profiles_active_release_fk"), "a head names a release of its own brand");

        // A publish points the profile at its release before it inserts that release, within one transaction.
        var next = Guid.NewGuid();
        await ExecuteAsync(dataSource, $"""
            BEGIN;
            UPDATE commerce.profiles SET active_release_id='{next}' WHERE brand_id='{rows.Brand}';
            INSERT INTO commerce.releases(id,organization_id,brand_id,revision,source_revision,snapshot,note,actor,
                published_at)
                VALUES ('{next}','{rows.Organization}','{rows.Brand}',2,1,jsonb_build_object(),'Second','person',now());
            COMMIT;
            """);
        await ExecuteAsync(dataSource, """
            UPDATE commerce.releases SET withdrawn_at=now(), withdrawn_by='person', withdrawal_reason='Mistake'
            """);
    }

    [Fact]
    public async Task DatabaseAt014WithABrokenRow_ShouldStopBeforeItChangesAnything()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 14);
        await SeedAsync(dataSource);
        await ExecuteAsync(dataSource, """
            UPDATE commerce.releases SET note='';
            UPDATE commerce.profiles SET active_release_id=gen_random_uuid();
            """);

        var migrate = await DeskTestHost.MigrateAsync(database.ConnectionString, deployed: true);

        migrate.Exit.Should().NotBe(0);
        (migrate.Output + migrate.Error).Should()
            .Contain("Migration 015 changed no row")
            .And.Contain("commerce.releases.note not 1-1000 characters (1 rows)")
            .And.Contain("commerce.profiles.active_release_id without a release of its brand (1 rows)");
        (await AppliedLevelAsync(dataSource)).Should().Be(14);
        (await ExistingIndexesAsync(dataSource)).Should().BeEmpty();
        (await ExistingConstraintsAsync(dataSource)).Should().BeEmpty();
    }

    [Fact]
    public async Task EveryMigration_ShouldApplyRollBackAndApplyAgain()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        var ordinals = EmbeddedMigrations()
            .Select(name => int.Parse(name.Split('/')[1][..3]))
            .Distinct()
            .Order()
            .ToList();
        ordinals.Should().EndWith(LatestLevel);

        foreach (var ordinal in ordinals)
        {
            await ApplyThroughAsync(database.ConnectionString, ordinal);
            await RunAsync(database.ConnectionString, ordinal, runner => runner.RollbackAsync());
            (await AppliedLevelAsync(dataSource)).Should().BeLessThan(ordinal, $"{ordinal:D3} rolls back");
            await ApplyThroughAsync(database.ConnectionString, ordinal);
            (await AppliedLevelAsync(dataSource)).Should().Be(ordinal, $"{ordinal:D3} applies again");
        }
    }

    [Fact]
    public async Task Migration015Scripts_ShouldSucceedWhenRunTwice()
    {
        await using var database = await StartDatabaseAsync();
        await using var dataSource = NpgsqlDataSource.Create(database.ConnectionString);
        await ApplyThroughAsync(database.ConnectionString, 15);
        var apply = await ScriptAsync($"Migrations/{Bounds}/Apply.sql");
        var rollback = await ScriptAsync($"Migrations/{Bounds}/Rollback.sql");

        await RunStatementsAsync(dataSource, apply);
        (await ExistingConstraintsAsync(dataSource)).Should().BeEquivalentTo(Constraints);
        await RunStatementsAsync(dataSource, rollback);
        await RunStatementsAsync(dataSource, rollback);
        (await ExistingIndexesAsync(dataSource)).Should().BeEmpty();
        (await ExistingConstraintsAsync(dataSource)).Should().BeEmpty();
        await RunStatementsAsync(dataSource, apply);
        (await ExistingIndexesAsync(dataSource)).Should().BeEquivalentTo(Indexes);
        (await ExistingConstraintsAsync(dataSource)).Should().BeEquivalentTo(Constraints);
    }

    internal static async Task<PostgresFixture> StartDatabaseAsync()
    {
        var database = new PostgresFixture(new PostgreSqlBuilder().WithImage("postgres:18-alpine").Build());
        await database.StartAsync();
        return database;
    }

    private static IEnumerable<string> EmbeddedMigrations() => typeof(FoundationRepository).Assembly
        .GetManifestResourceNames()
        .Where(name => name.StartsWith("Migrations/", StringComparison.Ordinal));

    internal static async Task<string> ScriptAsync(string name)
    {
        await using var resource = typeof(FoundationRepository).Assembly.GetManifestResourceStream(name)!;
        using var reader = new StreamReader(resource);
        return await reader.ReadToEndAsync();
    }

    internal static Task ApplyThroughAsync(string connection, int ordinal) =>
        RunAsync(connection, ordinal, runner => runner.ApplyPendingAsync("test"));

    /// <summary>Runs Desk's set as an image holding the migrations through <paramref name="ordinal"/> would.</summary>
    private static async Task RunAsync(
        string connection,
        int ordinal,
        Func<IMigrationRunnerService, Task<Result<IReadOnlyList<string>>>> verb)
    {
        var root = Directory.CreateTempSubdirectory("brand-workspace-set-");
        try
        {
            foreach (var name in EmbeddedMigrations())
            {
                var parts = name.Split('/');
                if (int.Parse(parts[1][..3]) > ordinal) continue;
                Directory.CreateDirectory(Path.Combine(root.FullName, parts[1]));
                await File.WriteAllTextAsync(Path.Combine(root.FullName, parts[1], parts[2]), await ScriptAsync(name));
            }
            var services = new ServiceCollection();
            services.AddLogging();
            services.AddSingleton(NpgsqlDataSource.Create(connection));
            services.AddSingleton<DbDataSource>(provider => provider.GetRequiredService<NpgsqlDataSource>());
            services.AddDataSourceConnectionFactory();
            services.AddDatabaseBespokeMigrations(root.FullName, options =>
            {
                options.Version = "99.0.0";
                options.Release = "99.0.0";
                options.AdvisoryLockId = 8_264_001;
                options.AllowRollback = true;
            });
            await using var provider = services.BuildServiceProvider();
            var result = await verb(provider.GetRequiredService<IMigrationRunnerService>());
            result.IsFailure(out AppError? error, out _).Should().BeFalse(error?.Message);
        }
        finally { root.Delete(true); }
    }

    /// <summary>Stores one row of every table 015 bounds or indexes, as Desk's code writes them.</summary>
    internal static async Task<(Guid Organization, Guid Brand)> SeedAsync(NpgsqlDataSource dataSource)
    {
        var organization = Guid.NewGuid();
        var brand = Guid.NewGuid();
        var release = Guid.NewGuid();
        var supplier = Guid.NewGuid();
        var person = Guid.NewGuid();
        var draft = Guid.NewGuid();
        await ExecuteAsync(dataSource, $"""
            INSERT INTO access.users(id,"DisplayName","IsActive","EmailConfirmed","PhoneNumberConfirmed",
                "TwoFactorEnabled","LockoutEnabled","AccessFailedCount")
                VALUES ('person','Schema fixture',true,false,false,false,false,0);
            INSERT INTO access.organizations(id,name,slug) VALUES ('{organization}','Schema fixture','schema-fixture');
            INSERT INTO preparation.brands(organization_id,id,name,time_zone)
                VALUES ('{organization}','{brand}','Schema','UTC');
            INSERT INTO preparation.drafts(organization_id,id,brand_id,current_revision,updated_at)
                VALUES ('{organization}','{draft}','{brand}',1,now());
            INSERT INTO preparation.draft_revisions(organization_id,draft_id,brand_id,revision,snapshot,created_by,
                created_at)
                VALUES ('{organization}','{draft}','{brand}',1,jsonb_build_object(),'person',now());
            INSERT INTO commerce.profiles(organization_id,brand_id,current_revision,public_slug,updated_at)
                VALUES ('{organization}','{brand}',1,'schema-fixture',now());
            INSERT INTO commerce.revisions(organization_id,brand_id,revision,snapshot,actor,created_at)
                VALUES ('{organization}','{brand}',1,jsonb_build_object(),'person',now());
            INSERT INTO commerce.releases(id,organization_id,brand_id,revision,source_revision,snapshot,note,actor,
                published_at)
                VALUES ('{release}','{organization}','{brand}',1,1,jsonb_build_object(),'First','person',now());
            UPDATE commerce.profiles SET active_release_id='{release}' WHERE brand_id='{brand}';
            INSERT INTO commerce.creative_imports(organization_id,id,brand_id,actor,created_at,snapshot)
                VALUES ('{organization}',gen_random_uuid(),'{brand}','person',now(),jsonb_build_object());
            INSERT INTO sourcing.suppliers(organization_id,id,name,stage,notes,revision,created_by,created_at,
                updated_at)
                VALUES ('{organization}','{supplier}','Schema mill','lead','',1,'person',now(),now());
            INSERT INTO sourcing.people(organization_id,id,supplier_id,name,notes,revision,created_by,created_at,
                updated_at)
                VALUES ('{organization}','{person}','{supplier}','Contact','',1,'person',now(),now());
            INSERT INTO sourcing.contact_routes(organization_id,id,supplier_id,person_id,channel,destination,verified,
                is_primary,notes,revision,created_by,created_at,updated_at)
                VALUES ('{organization}',gen_random_uuid(),'{supplier}','{person}','other','desk',false,false,'',1,
                    'person',now(),now());
            """);
        return (organization, brand);
    }

    internal static async Task ExecuteAsync(NpgsqlDataSource dataSource, string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    /// <summary>Runs a script as the runner runs a no-transaction one, each statement by itself.</summary>
    internal static async Task RunStatementsAsync(NpgsqlDataSource dataSource, string script)
    {
        foreach (var statement in new SqlStatementParser().Parse(script)) await ExecuteAsync(dataSource, statement);
    }

    private static async Task<(string State, string? Constraint)> RefusalAsync(NpgsqlDataSource dataSource, string sql)
    {
        var write = () => ExecuteAsync(dataSource, sql);
        var refusal = (await write.Should().ThrowAsync<PostgresException>()).Which;
        return (refusal.SqlState, refusal.ConstraintName);
    }

    internal static async Task<int> AppliedLevelAsync(NpgsqlDataSource dataSource)
    {
        await using var command =
            dataSource.CreateCommand("SELECT COALESCE(max(ordinal),0) FROM public.migration_history");
        return Convert.ToInt32(await command.ExecuteScalarAsync());
    }

    internal static async Task<IReadOnlyList<string>> ExistingIndexesAsync(NpgsqlDataSource dataSource)
    {
        var existing = new List<string>();
        foreach (var index in Indexes)
        {
            await using var command = dataSource.CreateCommand($"SELECT to_regclass('{index}') IS NOT NULL");
            if ((bool)(await command.ExecuteScalarAsync())!) existing.Add(index);
        }
        return existing;
    }

    internal static async Task<IReadOnlyList<string>> ExistingConstraintsAsync(NpgsqlDataSource dataSource)
    {
        // Other schemas name their own tables' constraints alike, so only commerce's count.
        await using var command = dataSource.CreateCommand(
            "SELECT conname FROM pg_constraint WHERE conname = ANY($1) AND connamespace = 'commerce'::regnamespace");
        command.Parameters.AddWithValue(Constraints);
        await using var reader = await command.ExecuteReaderAsync();
        var existing = new List<string>();
        while (await reader.ReadAsync()) existing.Add(reader.GetString(0));
        return existing;
    }
}
