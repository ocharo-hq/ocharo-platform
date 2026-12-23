using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>Writes to two different rows at once are both saved; only a real revision clash answers 409.</summary>
public sealed class ConcurrentWriteTests
{
    private const int Pairs = 50;
    private const int CatalogueSize = 20;
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Update_ShouldSaveBoth_WhenTwoDifferentProductsAreSavedAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        var ids = new List<string>();
        for (var index = 0; index < CatalogueSize; index++)
            ids.Add((await products.CreateAsync(Product(), Ct)).Document.Id);
        await AnalyzeAsync(harness);
        var revisions = new[] { 1, 1 };

        async Task SaveAsync(int index) =>
            revisions[index] = (await products.UpdateAsync(ids[index], Product() with { ExpectedRevision = revisions[index] }, Ct)).Revision;

        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
            conflicts += await RefusedAsync(() => SaveAsync(0), () => SaveAsync(1));

        conflicts.Should().Be(0);
        revisions.Should().AllBeEquivalentTo(Pairs + 1);
    }

    [Fact]
    public async Task Create_ShouldSaveBoth_WhenTwoDifferentProductsAreAddedAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;

        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
            conflicts += await RefusedAsync(
                () => products.CreateAsync(Product() with { Id = $"left-{pair}", VariantCode = "v01" }, Ct),
                () => products.CreateAsync(Product() with { Id = $"right-{pair}", VariantCode = "v01" }, Ct));

        conflicts.Should().Be(0);
        (await products.ListAsync(new ProductFilter(null, null, null, null, null), Ct)).Should().HaveCount(Pairs * 2);
    }

    [Fact]
    public async Task Update_ShouldSaveBoth_WhenTwoDifferentCollectionsAreSavedAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var collections = harness.Collections;
        var ids = new[] { "left", "right" };
        var revisions = new[] { 0, 0 };

        async Task SaveAsync(int index) =>
            revisions[index] = (await collections.SaveAsync(
                revisions[index] == 0 ? null : ids[index],
                new CollectionInput(revisions[index] == 0 ? null : revisions[index], ids[index], new CollectionNames("Set", null, null), null, [], false, 0),
                Ct)).Revision;

        await RefusedAsync(() => SaveAsync(0));
        await RefusedAsync(() => SaveAsync(1));
        await AnalyzeAsync(harness);
        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
            conflicts += await RefusedAsync(() => SaveAsync(0), () => SaveAsync(1));

        conflicts.Should().Be(0);
        revisions.Should().AllBeEquivalentTo(Pairs + 1);
    }

    [Fact]
    public async Task Update_ShouldSaveBoth_WhenTwoDifferentDesignsAreSavedAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var designs = harness.Designs;
        var saved = new[]
        {
            await designs.SaveAsync(null, new("Left", Snapshot("left")), Ct),
            await designs.SaveAsync(null, new("Right", Snapshot("right")), Ct),
        };

        async Task SaveAsync(int index) =>
            saved[index] = await designs.SaveAsync(saved[index].Id, new(saved[index].Title, saved[index].Snapshot, saved[index].Revision), Ct);

        await AnalyzeAsync(harness);
        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
            conflicts += await RefusedAsync(() => SaveAsync(0), () => SaveAsync(1));

        conflicts.Should().Be(0);
        saved.Select(design => design.Revision).Should().AllBeEquivalentTo(Pairs + 1);
    }

    [Fact]
    public async Task Update_ShouldRefuseOne_WhenTheSameProductIsSavedTwiceAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        var id = (await products.CreateAsync(Product(), Ct)).Document.Id;
        var revision = 1;

        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
        {
            conflicts += await RefusedAsync(
                () => products.UpdateAsync(id, Product() with { ExpectedRevision = revision }, Ct),
                () => products.UpdateAsync(id, Product() with { ExpectedRevision = revision }, Ct));
            revision++;
        }

        conflicts.Should().Be(Pairs);
        (await products.GetAsync(id, Ct)).Revision.Should().Be(Pairs + 1);
    }

    [Fact]
    public async Task Create_ShouldRefuseOne_WhenOneProductIdIsAddedTwiceAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;

        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
        {
            var input = Product() with { Id = $"same-{pair}", VariantCode = "v01" };
            conflicts += await RefusedAsync(() => products.CreateAsync(input, Ct), () => products.CreateAsync(input, Ct));
        }

        conflicts.Should().Be(Pairs);
        (await products.ListAsync(new ProductFilter(null, null, null, null, null), Ct)).Should().HaveCount(Pairs);
    }

    [Fact]
    public async Task Create_ShouldRefuseOne_WhenOneDesignSlugIsTakenTwiceAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var designs = harness.Designs;

        var conflicts = 0;
        for (var pair = 0; pair < Pairs; pair++)
        {
            var input = Snapshot($"same-{pair}");
            conflicts += await RefusedAsync(
                () => designs.SaveAsync(null, new("Left", input), Ct),
                () => designs.SaveAsync(null, new("Right", input), Ct));
        }

        conflicts.Should().Be(Pairs);
        (await designs.ListAsync(false, Ct)).Should().HaveCount(Pairs);
    }

    [Fact]
    public async Task Update_ShouldRefuseOne_WhenTwoDesignsTakeOneSlugAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var designs = harness.Designs;
        var left = await designs.SaveAsync(null, new("Left", Snapshot("left")), Ct);
        var right = await designs.SaveAsync(null, new("Right", Snapshot("right")), Ct);
        var leftRevision = left.Revision;
        var rightRevision = right.Revision;

        for (var pair = 0; pair < Pairs; pair++)
        {
            var taken = Snapshot($"taken-{pair}");
            var conflicts = await RefusedAsync(
                async () => leftRevision = (await designs.SaveAsync(left.Id, new("Left", taken, leftRevision), Ct)).Revision,
                async () => rightRevision = (await designs.SaveAsync(right.Id, new("Right", taken, rightRevision), Ct)).Revision);

            conflicts.Should().Be(1);
        }

        (await designs.ListAsync(false, Ct)).Select(design => design.Catalogue.Slug).Should().OnlyHaveUniqueItems();
    }

    [Fact]
    public async Task Settings_ShouldNeverOrphanAProduct_WhenItsTypeIsRemovedWhileItIsAdded()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var added = Enumerable.Range(0, 20).Select(number => new GarmentTypeDefinition($"type-{number}", "Type", "Type", "Type")).ToArray();
        var settings = CatalogueSettings.Default() with { GarmentTypes = [.. CatalogueSettings.Default().GarmentTypes, .. added] };
        var revision = (await harness.Settings.SaveAsync(settings, 0, Ct)).Revision;

        foreach (var type in added)
        {
            var without = settings with { GarmentTypes = settings.GarmentTypes.Where(garment => garment.Key != type.Key).ToList() };
            var removing = SucceededAsync(() => harness.Settings.SaveAsync(without, revision, Ct));
            var adding = SucceededAsync(() => harness.Products.CreateAsync(Product() with { GarmentType = type.Key, VariantCode = "v01" }, Ct));
            var outcomes = await Task.WhenAll(removing, adding);

            outcomes.Count(succeeded => succeeded).Should().Be(1);
            if (outcomes[0])
            {
                settings = without;
                revision++;
            }
        }
    }

    private static Task<bool> SucceededAsync(Func<Task> write) => Task.Run(async () =>
    {
        try
        {
            await write();
            return true;
        }
        catch (CatalogueRejection)
        {
            return false;
        }
    });

    private static async Task<int> RefusedAsync(params Func<Task>[] writes)
    {
        var refused = await Task.WhenAll(writes.Select(write => Task.Run(async () =>
        {
            try
            {
                await write();
                return 0;
            }
            catch (CatalogueRejection rejection) when (rejection.StatusCode == 409)
            {
                return 1;
            }
        })));
        return refused.Sum();
    }

    /// <summary>Gives the planner the real table sizes, as autovacuum does on a running store.</summary>
    private static async Task AnalyzeAsync(CatalogueHarness harness)
    {
        await using var command = harness.Services.GetRequiredService<NpgsqlDataSource>().CreateCommand("ANALYZE");
        await command.ExecuteNonQueryAsync(Ct);
    }

    private static ProductInput Product() => new()
    {
        GarmentType = "nimcha",
        Locales = new ProductLocales(new ProductLocale(LocaleStatus.Draft, "Nimcha", null, null, null), ProductLocale.Empty(), ProductLocale.Empty()),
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
