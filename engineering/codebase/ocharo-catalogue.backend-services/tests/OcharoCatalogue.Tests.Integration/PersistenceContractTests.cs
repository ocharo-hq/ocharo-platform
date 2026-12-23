using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Hashers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Persistence;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The repository contracts: range writes, insert-if-absent, narrowed reads and guarded writes.</summary>
public sealed class PersistenceContractTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task UpdateRange_ShouldSaveEveryProduct_WhenEveryRevisionMatches()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        await SeedAsync(harness, "nimcha-v01", "nimcha-v02");

        var conflicting = await repository.UpdateProductRangeAsync([Edit(harness, "nimcha-v01", 1), Edit(harness, "nimcha-v02", 1)], Ct);

        conflicting.Should().BeEmpty();
        (await repository.GetProductsAsync(Ct)).Select(product => product.Revision).Should().AllBeEquivalentTo(2);
        (await repository.GetRevisionsAsync("nimcha-v02", Ct)).Select(revision => revision.Revision)
            .Should().BeEquivalentTo([2, 1], options => options.WithStrictOrdering());
    }

    [Fact]
    public async Task UpdateRange_ShouldSaveNothingAndNameTheConflicts_WhenOneProductMoved()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        await SeedAsync(harness, "nimcha-v01", "nimcha-v02", "nimcha-v03");
        var moved = Edit(harness, "nimcha-v02", 1);
        await repository.UpdateProductAsync(moved.Record, moved.ExpectedRevision, "Edited beside", Ct);

        var conflicting = await repository.UpdateProductRangeAsync(
            [Edit(harness, "nimcha-v01", 1), Edit(harness, "nimcha-v02", 1), Edit(harness, "nimcha-v09", 1), Edit(harness, "nimcha-v03", 1)],
            Ct);

        conflicting.Should().BeEquivalentTo(["nimcha-v02", "nimcha-v09"]);
        (await repository.FindProductAsync("nimcha-v01", Ct))!.Revision.Should().Be(1);
        (await repository.FindProductAsync("nimcha-v03", Ct))!.Revision.Should().Be(1);
        (await repository.GetRevisionsAsync("nimcha-v01", Ct)).Should().ContainSingle();
    }

    [Fact]
    public async Task UpdateRange_ShouldLetOneRangeWin_WhenTwoShareProductsInOppositeOrder()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var ids = Enumerable.Range(1, 8).Select(number => $"nimcha-v{number:00}").ToArray();
        await SeedAsync(harness, ids);

        for (var round = 1; round <= 10; round++)
        {
            var outcomes = await Task.WhenAll(new[] { ids, ids.Reverse().ToArray() }.Select(order => Task.Run(() =>
                harness.Get<ICatalogueRepository>().UpdateProductRangeAsync(order.Select(id => Edit(harness, id, round)).ToArray(), Ct))));

            outcomes.Select(conflicting => conflicting.Count).Should().BeEquivalentTo([0, ids.Length]);
        }
    }

    [Fact]
    public async Task Write_ShouldSaveOnlyItsOwnRow_WhenAnEarlierOneFailedInTheSameScope()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        await repository.InsertProductAsync(Record(harness, "nimcha-v01"), "Seed", Ct);

        var taken = (await FluentActions.Awaiting(() => repository.InsertProductAsync(Record(harness, "nimcha-v01"), "Seed", Ct))
            .Should().ThrowAsync<AppException>()).Which;
        await repository.InsertProductAsync(Record(harness, "nimcha-v02"), "Seed", Ct);

        taken.Error.Type.Should().Be(AppErrorType.Conflict);
        (await repository.GetProductIdsAsync(null, Ct)).Should().BeEquivalentTo(["nimcha-v01", "nimcha-v02"]);
    }

    [Fact]
    public async Task Reads_ShouldNarrowInTheStore_WhenAskedByColumnIdOrType()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        await repository.InsertProductAsync(Record(harness, "nimcha-v01"), "Seed", Ct);
        await repository.InsertProductAsync(Record(harness, "baska-v01", "baska", ProductStatus.Archived), "Seed", Ct);
        await repository.InsertProductAsync(Record(harness, "baska-v02", "baska"), "Seed", Ct);

        (await repository.GetGarmentTypesInUseAsync(Ct)).Should().BeEquivalentTo(["baska", "nimcha"], options => options.WithStrictOrdering());
        (await repository.GetProductIdsAsync("baska", Ct)).Should().BeEquivalentTo(["baska-v01", "baska-v02"]);
        (await repository.GetProductsAsync(new ProductCriteria(GarmentType: "baska", Status: ProductStatus.Draft), Ct))
            .Should().ContainSingle(product => product.Id == "baska-v02");
        (await repository.GetProductsAsync(new ProductCriteria(Ids: ["nimcha-v01", "missing"]), Ct))
            .Should().ContainSingle(product => product.Id == "nimcha-v01");
        (await repository.GetProductsAsync(new ProductCriteria(Ids: []), Ct)).Should().BeEmpty();
        (await repository.GetProductsAsync(new ProductCriteria(), Ct)).Should().HaveCount(3);
    }

    [Fact]
    public async Task HashReads_ShouldFindTheProductAndReleaseHoldingAnImage_WhenItIsPublished()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var (designId, releaseId, _) = await PublishedEditionFixture.PublishAsync(harness);
        var products = harness.Get<ICatalogueRepository>();
        var designs = harness.Get<IDesignRepository>();
        var hash = CatalogueJson.Read<ProductDocument>((await products.FindProductAsync(PublishedEditionFixture.ProductId, Ct))!.Json).Media[0].Sha256;
        var unknown = new string('a', 64);

        (await products.GetKnownMediaHashesAsync([hash, unknown, hash], Ct)).Should().BeEquivalentTo([hash]);
        (await products.GetKnownMediaHashesAsync([], Ct)).Should().BeEmpty();
        (await products.GetProductsByMediaHashAsync(hash, Ct)).Should().ContainSingle(product => product.Id == PublishedEditionFixture.ProductId);
        (await products.GetProductsByMediaHashAsync(unknown, Ct)).Should().BeEmpty();
        (await products.GetProductsByMediaHashAsync("%", Ct)).Should().BeEmpty();
        (await products.GetProductMediaHashesAsync([unknown, hash, hash], Ct)).Should().BeEquivalentTo([hash]);
        (await products.GetProductMediaHashesAsync([], Ct)).Should().BeEmpty();
        (await designs.PublicReleasesByMediaHashAsync(hash, Ct)).Should().ContainSingle(release => release.Id == releaseId);
        (await designs.PublicReleasesByMediaHashAsync(unknown, Ct)).Should().BeEmpty();
        (await designs.PublicReleasesByMediaHashAsync("%", Ct)).Should().BeEmpty();
        (await designs.PublishedLocalesAsync(PublishedEditionFixture.Slug, Ct)).Should().BeEquivalentTo([PublishedEditionFixture.Locale]);
        (await designs.ReleasesAsync(designId, Ct)).Should().ContainSingle(release => release.Id == releaseId && release.PublishedAtUtc != null);
        (await designs.RevisionsAsync(designId, Ct)).Should().ContainSingle(revision => revision.Id == designId && revision.Revision == 1);

        await harness.Releases.WithdrawAsync(designId, 1, Ct);

        (await designs.PublicReleasesByMediaHashAsync(hash, Ct)).Should().BeEmpty();
        (await designs.PublishedLocalesAsync(PublishedEditionFixture.Slug, Ct)).Should().BeEmpty();
    }

    [Fact]
    public async Task StoreMedia_ShouldSucceedBoth_WhenTheSameBytesAreUploadedAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var hashes = new List<string>();

        for (var shade = 0; shade < 20; shade++)
        {
            var bytes = CatalogueHarness.Png((byte)shade);
            var stored = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(() => harness.Get<IMediaStore>().StoreAsync(bytes, Ct))));
            stored.Select(record => record.Sha256).Distinct().Should().ContainSingle();
            hashes.Add(stored[0].Sha256);
        }

        (await harness.Get<ICatalogueRepository>().GetKnownMediaHashesAsync(hashes, Ct)).Should().HaveCount(20);
    }

    [Fact]
    public async Task Prepare_ShouldSucceedBoth_WhenTwoReleasesShareArtifactsAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var design = await harness.Designs.SaveAsync(null, new("Spring", Snapshot("spring")), Ct);
        var fingerprint = DesignFingerprint.Create([], null, []);
        var shas = Enumerable.Range(0, 20).Select(number => number.ToString("x64")).ToArray();

        foreach (var sha in shas)
        {
            await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => Task.Run(() => harness.Get<IDesignRepository>().PrepareAsync(
                new CatalogueReleaseRecord
                {
                    Id = Guid.CreateVersion7(), DesignId = design.Id, DesignRevision = 1, Slug = "spring", Locale = "en",
                    CreatedAtUtc = harness.Clock.GetUtcNow(), Fingerprint = fingerprint, ProductIdsJson = "[]", Json = "{}",
                },
                [new ReleaseArtifact(sha, "application/pdf", "catalogue.pdf", () => new MemoryStream([1, 2, 3]))],
                [new CatalogueReleaseFileRecord { Sha256 = sha, ContentType = "application/pdf", FileId = "file" }],
                Ct))));
        }

        var designs = harness.Get<IDesignRepository>();
        (await designs.ReleasesAsync(design.Id, Ct)).Should().HaveCount(40);
        (await designs.AssetAsync(shas[0], Ct))!.Bytes.Should().Equal(1, 2, 3);
        (await designs.ReleaseFileAsync(shas[0], Ct))!.FileId.Should().Be("file");
    }

    [Fact]
    public async Task DeleteCollection_ShouldRefuseAStaleRevision_WhenItWasSavedSince()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        var input = new CollectionInput(null, "wave-1", new CollectionNames("Wave", null, null), null, [], false, 0);
        await harness.Collections.SaveAsync(null, input, Ct);
        await harness.Collections.SaveAsync("wave-1", input with { ExpectedRevision = 1 }, Ct);

        var stale = (await FluentActions.Awaiting(() => repository.DeleteCollectionAsync("wave-1", 1, Ct)).Should().ThrowAsync<AppException>()).Which;
        var kept = await repository.FindCollectionAsync("wave-1", Ct);
        await repository.DeleteCollectionAsync("wave-1", 2, Ct);
        var gone = (await FluentActions.Awaiting(() => repository.DeleteCollectionAsync("wave-1", 2, Ct)).Should().ThrowAsync<AppException>()).Which;

        stale.Error.Type.Should().Be(AppErrorType.Conflict);
        kept!.Revision.Should().Be(2);
        gone.Error.Type.Should().Be(AppErrorType.NotFound);
        (await repository.FindCollectionAsync("wave-1", Ct)).Should().BeNull();
    }

    [Fact]
    public async Task SaveSettings_ShouldRefuseDroppingAGarmentType_WhenAProductHasIt()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var repository = harness.Get<ICatalogueRepository>();
        await repository.InsertProductAsync(Record(harness, "abaya-v01", "abaya"), "Seed", Ct);
        var row = new SettingsRecord { Id = "catalogue", Json = CatalogueJson.Write(Without("abaya")) };

        var error = (await FluentActions.Awaiting(() => repository.SaveSettingsAsync(row, null, Ct)).Should().ThrowAsync<AppException>()).Which;

        error.Error.Type.Should().Be(AppErrorType.Validation);
        error.Error.Message.Should().Contain("abaya");
        (await repository.FindSettingsAsync(Ct)).Should().BeNull();
    }

    [Fact]
    public async Task SaveSettings_ShouldWaitForAProductBeingAdded_WhenItDropsThatType()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await using var connection = await harness.Services.GetRequiredService<NpgsqlDataSource>().OpenConnectionAsync(Ct);
        await using var adding = await connection.BeginTransactionAsync(Ct);
        await ExecuteAsync(connection, $"SELECT pg_advisory_xact_lock_shared({CatalogueDatabaseConstants.SettingsLockId})");
        await ExecuteAsync(connection, "INSERT INTO catalogue.products VALUES ('abaya-v01', 'abaya', 'draft', 0, 1, now(), now(), '{}')");

        var saving = Task.Run(() => harness.Settings.SaveAsync(Without("abaya"), 0, Ct));
        var first = await Task.WhenAny(saving, Task.Delay(TimeSpan.FromSeconds(2), Ct));
        await adding.CommitAsync(Ct);

        first.Should().NotBeSameAs(saving);
        (await FluentActions.Awaiting(() => saving).Should().ThrowAsync<CatalogueRejection>()).Which.Message.Should().Contain("abaya");
    }

    [Fact]
    public async Task AddProduct_ShouldWaitForASettingsSave_WhenThatDropsItsType()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await using var connection = await harness.Services.GetRequiredService<NpgsqlDataSource>().OpenConnectionAsync(Ct);
        await using var saving = await connection.BeginTransactionAsync(Ct);
        await ExecuteAsync(connection, $"SELECT pg_advisory_xact_lock({CatalogueDatabaseConstants.SettingsLockId})");
        await using (var insert = new NpgsqlCommand("INSERT INTO catalogue.settings VALUES ('catalogue', 1, $1)", connection))
        {
            insert.Parameters.AddWithValue(CatalogueJson.Write(Without("abaya")));
            await insert.ExecuteNonQueryAsync(Ct);
        }

        var adding = Task.Run(() => harness.Get<ICatalogueRepository>().InsertProductAsync(Record(harness, "abaya-v01", "abaya"), "Seed", Ct));
        var first = await Task.WhenAny(adding, Task.Delay(TimeSpan.FromSeconds(2), Ct));
        await saving.CommitAsync(Ct);

        first.Should().NotBeSameAs(adding);
        (await FluentActions.Awaiting(() => adding).Should().ThrowAsync<AppException>()).Which.Error.Type.Should().Be(AppErrorType.Validation);
        (await harness.Get<ICatalogueRepository>().GetProductIdsAsync(null, Ct)).Should().BeEmpty();
    }

    [Fact]
    public async Task SaveDesign_ShouldRefuseASlugOutsideTheRule_WhenTheRepositoryIsHandedOne()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var record = new CatalogueDesignRecord
        {
            Id = Guid.CreateVersion7(), Title = "Spring", Slug = "spring\n", Locale = "en", Json = "{}",
            CreatedAtUtc = harness.Clock.GetUtcNow(), UpdatedAtUtc = harness.Clock.GetUtcNow(),
        };

        var error = (await FluentActions.Awaiting(() => harness.Get<IDesignRepository>().SaveAsync(record, null, Ct))
            .Should().ThrowAsync<AppException>()).Which;

        error.Error.Type.Should().Be(AppErrorType.Validation);
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static async Task SeedAsync(CatalogueHarness harness, params string[] ids)
    {
        var repository = harness.Get<ICatalogueRepository>();
        foreach (var id in ids)
            await repository.InsertProductAsync(Record(harness, id), "Seed", Ct);
    }

    private static ProductUpdate Edit(CatalogueHarness harness, string id, int expectedRevision) =>
        new(Record(harness, id, revision: expectedRevision + 1), expectedRevision, "Edited");

    private static ProductRecord Record(
        CatalogueHarness harness,
        string id,
        string garmentType = "nimcha",
        string status = ProductStatus.Draft,
        int revision = 1) =>
        ProductProjections.ToRecord(
            new ProductDocument { Id = id, GarmentType = garmentType, VariantCode = "v01", Status = status, Locales = ProductLocales.Empty() },
            revision,
            harness.Clock.GetUtcNow(),
            harness.Clock.GetUtcNow());

    private static CatalogueSettings Without(string garmentType) => CatalogueSettings.Default() with
    {
        GarmentTypes = CatalogueSettings.Default().GarmentTypes.Where(garment => garment.Key != garmentType).ToList(),
    };

    private static JsonElement Snapshot(string slug) => JsonSerializer.SerializeToElement(new
    {
        schemaVersion = 1, kind = "catalogue", templateId = "catalogue-blank", locale = "en",
        catalogue = new
        {
            slug, description = "", isActive = true, outputs = new { web = true, pdf = false },
            web = new { theme = "editorial", pages = new[] { new { id = "web-one", title = "Pieces", layout = "grid", isActive = true, productIds = Array.Empty<string>() } } },
        },
        productRevisions = new Dictionary<string, int>(),
        pages = Array.Empty<object>(),
    }, CatalogueJson.Options);
}
