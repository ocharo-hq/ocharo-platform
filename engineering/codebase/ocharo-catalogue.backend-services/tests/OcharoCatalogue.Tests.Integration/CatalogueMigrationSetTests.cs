using Npgsql;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>Every script of the set reruns and inverts, and the release before it keeps writing after it.</summary>
public sealed class CatalogueMigrationSetTests
{
    private const string Baseline = "001-baseline";
    private const string ProductReleases = "002-product-releases";
    private const string Authorship = "003-authorship";
    private const string ReleaseHistory = "004-release-history";
    private const string CollectionSaveTime = "005-collection-save-time";
    private const string CollectionHidden = "006-collection-hidden-by-person";

    // What the release before 002 to 006 writes: its own columns, by name, as EF does.
    private const string OldWrites =
        """
        INSERT INTO catalogue.products (id, garment_type, status, sort_order, revision, created_at, updated_at, document)
        VALUES ('nimcha-v01', 'nimcha', 'active', 0, 1, now(), now(), '{}');
        INSERT INTO catalogue.product_revisions (id, product_id, revision, saved_at, summary, document)
        VALUES (uuidv7(), 'nimcha-v01', 1, now(), 'Seed', '{}');
        INSERT INTO catalogue.collections (id, sort_order, revision, updated_at, document) VALUES ('spring', 0, 1, now(), '{}');
        INSERT INTO catalogue.settings (id, revision, document) VALUES ('settings', 1, '{}');
        INSERT INTO catalogue.catalogue_designs (id, title, slug, locale, revision, archived, created_at, updated_at, document)
        VALUES ('00000000-0000-0000-0000-000000000001', 'Spring', 'spring', 'en', 1, false, now(), now(), '{}');
        INSERT INTO catalogue.catalogue_design_revisions (id, design_id, revision, title, saved_at, document)
        VALUES (uuidv7(), '00000000-0000-0000-0000-000000000001', 1, 'Spring', now(), '{}');
        INSERT INTO catalogue.catalogue_releases (id, design_id, design_revision, slug, locale, created_at, fingerprint, product_ids_json, document)
        VALUES (uuidv7(), '00000000-0000-0000-0000-000000000001', 1, 'spring', 'en', now(), 'f', '[]', '{}');
        INSERT INTO catalogue.media_blobs (sha256, content_type, byte_length, blob_path, stored_at)
        VALUES ('aa', 'image/png', 1, 'aa', now());
        """;

    [Fact]
    public async Task Baseline_ShouldRerunAndInvert_WhenAppliedAndRolledBackTwice()
    {
        await using var dataSource = await CreateAsync();

        await ApplyTwiceAsync(dataSource, Baseline);
        (await TablesAsync(dataSource)).Should().Be(12);
        await RollBackTwiceAsync(dataSource, Baseline);
        (await TablesAsync(dataSource)).Should().Be(0);
        await RunAsync(dataSource, Script(Baseline, "Apply.sql"));
        (await TablesAsync(dataSource)).Should().Be(12);
    }

    [Fact]
    public async Task LaterScripts_ShouldRerunAndInvert_WhenTheStoreHoldsRows()
    {
        await using var dataSource = await CreateAsync(Baseline);
        await RunAsync(dataSource, OldWrites);
        var before = await ColumnsAsync(dataSource);

        await ApplyTwiceAsync(dataSource, ProductReleases);
        await ApplyTwiceAsync(dataSource, Authorship);
        await ApplyTwiceAsync(dataSource, ReleaseHistory);
        await ApplyTwiceAsync(dataSource, CollectionSaveTime);
        await ApplyTwiceAsync(dataSource, CollectionHidden);
        var after = await ColumnsAsync(dataSource);
        await RollBackTwiceAsync(dataSource, CollectionHidden);
        await RollBackTwiceAsync(dataSource, CollectionSaveTime);
        await RollBackTwiceAsync(dataSource, ReleaseHistory);
        await RollBackTwiceAsync(dataSource, Authorship);
        await RollBackTwiceAsync(dataSource, ProductReleases);
        var back = await ColumnsAsync(dataSource);
        await RunAsync(dataSource, Script(ProductReleases, "Apply.sql"));
        await RunAsync(dataSource, Script(Authorship, "Apply.sql"));
        await RunAsync(dataSource, Script(ReleaseHistory, "Apply.sql"));
        await RunAsync(dataSource, Script(CollectionSaveTime, "Apply.sql"));
        await RunAsync(dataSource, Script(CollectionHidden, "Apply.sql"));

        after.Should().Contain(["product_releases.document", "product_release_images.sha256", "settings.saved_by_name",
            "settings.saved_by_revision", "collection_deletions.deleted_by_subject", "collections.saved_by_at",
            "collections.is_hidden_by_person"]);
        back.Should().Equal(before);
        (await ColumnsAsync(dataSource)).Should().Equal(after);
        (await CountAsync(dataSource, "SELECT count(*) FROM catalogue.catalogue_releases WHERE prepared_by_subject IS NULL")).Should().Be(1);
    }

    [Fact]
    public async Task OldRelease_ShouldKeepWriting_WhenTheNewScriptsAreAppliedAlready()
    {
        await using var dataSource = await CreateAsync(
            Baseline, ProductReleases, Authorship, ReleaseHistory, CollectionSaveTime, CollectionHidden);

        await RunAsync(dataSource, OldWrites);

        foreach (var table in new[] { "product_revisions", "collections", "settings", "catalogue_design_revisions" })
        {
            (await CountAsync(dataSource, $"SELECT count(*) FROM catalogue.{table} WHERE saved_by_subject IS NULL")).Should().Be(1, table);
        }

        (await CountAsync(dataSource, "SELECT count(*) FROM catalogue.product_releases")).Should().Be(0, "the scripts make no release");
    }

    [Fact]
    public async Task Upgrade_ShouldKeepTheFeed_WhenTheStoreWasFilledBeforeTheScripts()
    {
        var database = await CatalogueTestDatabase.CreateBareAsync();
        await using var dataSource = await CreateOnAsync(database, Baseline);
        var product = ProductFixtures.Ready();
        await RunAsync(
            dataSource,
            $$"""
              INSERT INTO catalogue.products (id, garment_type, status, sort_order, revision, created_at, updated_at, document)
              VALUES ('nimcha-v01', 'nimcha', 'active', 0, 2, now(), now(), '{{CatalogueJson.Write(product)}}');
              INSERT INTO catalogue.product_revisions (id, product_id, revision, saved_at, summary, document)
              VALUES (uuidv7(), 'nimcha-v01', 1, now(), 'Created', '{{CatalogueJson.Write(product with { Status = "draft" })}}'),
                     (uuidv7(), 'nimcha-v01', 2, now(), 'Activated', '{{CatalogueJson.Write(product)}}');
              INSERT INTO catalogue.collections (id, sort_order, revision, updated_at, document)
              VALUES ('spring', 0, 3, now(), '{"id":"spring","names":{"uz":"Bahor"},"productIds":["nimcha-v01"],"isPublished":true}');
              INSERT INTO catalogue.settings (id, revision, document)
              VALUES ('{{CatalogueKeys.SettingsId}}', 4, '{{CatalogueJson.Write(CatalogueSettings.Default() with { PriceNote = "Ask us" })}}');
              """);
        foreach (var script in new[] { ProductReleases, Authorship, ReleaseHistory, CollectionSaveTime, CollectionHidden })
        {
            await RunAsync(dataSource, Script(script, "Apply.sql"));
        }

        await using var harness = await CatalogueHarness.CreateAsync(
            settings: new Dictionary<string, string?> { [CatalogueTestDatabase.ConnectionKey] = database });
        await harness.Get<SystemProductReleaseService>().EnsureAsync(CancellationToken.None);
        var feed = await harness.Feed.BuildAsync("uz", CancellationToken.None);

        feed.Products.Should().ContainSingle().Which.Pricing!.Retail.Should().Be(130_000);
        feed.Collections.Should().ContainSingle().Which.ProductIds.Should().Equal("nimcha-v01");
        feed.PriceNote.Should().Be("Ask us");
    }

    [Fact]
    public async Task ReleaseHistoryRollback_ShouldDropOnlyTheReleasesWithoutContent_WhenOneLostIt()
    {
        await using var dataSource = await CreateAsync(Baseline, ProductReleases, Authorship, ReleaseHistory);
        await RunAsync(
            dataSource,
            """
            INSERT INTO catalogue.product_releases (id, revision, note, product_count, collection_count, published_at, document, source_release_id)
            VALUES ('00000000-0000-0000-0000-000000000001', 1, 'Old', 0, 0, now(), NULL, NULL),
                   ('00000000-0000-0000-0000-000000000002', 2, 'Put back', 0, 0, now(), '{}', '00000000-0000-0000-0000-000000000001');
            """);

        await RollBackTwiceAsync(dataSource, ReleaseHistory);

        (await CountAsync(dataSource, "SELECT sum(revision) FROM catalogue.product_releases")).Should().Be(2);
    }

    [Fact]
    public async Task ProductRelease_ShouldBeRefusedByTheStore_WhenTheHostMadeItAndAPersonPublishedIt()
    {
        await using var dataSource = await CreateAsync(Baseline, ProductReleases, Authorship, ReleaseHistory);

        var writing = () => RunAsync(
            dataSource,
            """
            INSERT INTO catalogue.product_releases
                (id, revision, note, product_count, collection_count, published_at, document, is_made_by_system, published_by_subject)
            VALUES (uuidv7(), 1, 'Reviewed', 0, 0, now(), '{}', true, 'owner')
            """);

        (await writing.Should().ThrowAsync<PostgresException>()).Which.ConstraintName.Should().Be("ck_product_releases_system");
    }

    [Theory]
    [InlineData("1, 'Reviewed', NULL, NULL", null)]
    [InlineData("0, 'Reviewed', NULL, NULL", "ck_product_releases_revision")]
    [InlineData("1, '  ', NULL, NULL", "ck_product_releases_note")]
    [InlineData("1, 'Reviewed', now(), NULL", "ck_product_releases_withdrawal")]
    [InlineData("1, 'Reviewed', now(), ' '", "ck_product_releases_withdrawal")]
    [InlineData("1, 'Reviewed', NULL, 'Wrong prices'", "ck_product_releases_withdrawal")]
    [InlineData("1, 'Reviewed', now(), 'Wrong prices'", null)]
    public async Task ProductRelease_ShouldBeRefusedByTheStore_WhenItIsNotWhole(string values, string? constraint)
    {
        await using var dataSource = await CreateAsync(Baseline, ProductReleases);

        var writing = () => RunAsync(
            dataSource,
            $"""
             INSERT INTO catalogue.product_releases
                 (id, revision, note, withdrawn_at, withdrawal_reason, product_count, collection_count, published_at, document)
             VALUES (uuidv7(), {values}, 0, 0, now(), '[]')
             """);

        if (constraint is null)
        {
            await writing.Should().NotThrowAsync();
        }
        else
        {
            (await writing.Should().ThrowAsync<PostgresException>()).Which.ConstraintName.Should().Be(constraint);
        }
    }

    private static async Task<NpgsqlDataSource> CreateAsync(params string[] scripts)
    {
        return await CreateOnAsync(await CatalogueTestDatabase.CreateBareAsync(), scripts);
    }

    private static async Task<NpgsqlDataSource> CreateOnAsync(string database, params string[] scripts)
    {
        var dataSource = NpgsqlDataSource.Create(database);
        await RunAsync(dataSource, "CREATE SCHEMA catalogue");
        foreach (var script in scripts)
        {
            await RunAsync(dataSource, Script(script, "Apply.sql"));
        }

        return dataSource;
    }

    private static async Task ApplyTwiceAsync(NpgsqlDataSource dataSource, string script)
    {
        await RunAsync(dataSource, Script(script, "Apply.sql"));
        await RunAsync(dataSource, Script(script, "Apply.sql"));
    }

    private static async Task RollBackTwiceAsync(NpgsqlDataSource dataSource, string script)
    {
        await RunAsync(dataSource, Script(script, "Rollback.sql"));
        await RunAsync(dataSource, Script(script, "Rollback.sql"));
    }

    private static string Script(string script, string file)
    {
        var assembly = typeof(OcharoCatalogueDbContext).Assembly;
        using var stream = assembly.GetManifestResourceStream($"{CatalogueDatabaseConstants.MigrationResourcePrefix}{script}/{file}")!;
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd().Replace("{{schema}}", CatalogueDatabaseConstants.Schema, StringComparison.Ordinal);
    }

    private static async Task RunAsync(NpgsqlDataSource dataSource, string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        await command.ExecuteNonQueryAsync();
    }

    private static Task<long> TablesAsync(NpgsqlDataSource dataSource)
    {
        return CountAsync(dataSource, "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'catalogue'");
    }

    private static async Task<long> CountAsync(NpgsqlDataSource dataSource, string sql)
    {
        await using var command = dataSource.CreateCommand(sql);
        return (long)(await command.ExecuteScalarAsync())!;
    }

    private static async Task<IReadOnlyList<string>> ColumnsAsync(NpgsqlDataSource dataSource)
    {
        await using var command = dataSource.CreateCommand(
            """
            SELECT columns.table_name || '.' || columns.column_name FROM information_schema.columns AS columns
            WHERE columns.table_schema = 'catalogue' ORDER BY 1
            """);
        await using var reader = await command.ExecuteReaderAsync();
        var names = new List<string>();
        while (await reader.ReadAsync())
        {
            names.Add(reader.GetString(0));
        }

        return names;
    }
}
