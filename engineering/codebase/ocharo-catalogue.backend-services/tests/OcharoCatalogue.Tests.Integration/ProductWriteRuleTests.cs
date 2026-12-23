using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>What a product write keeps, resets and refuses, whichever screen sends it.</summary>
public sealed class ProductWriteRuleTests
{
    private const string Id = "nimcha-v01";
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Update_ShouldNameWhatChanged_WhenSaved()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        var input = Draft() with { Stock = new Dictionary<string, int> { ["S"] = 3 } };
        await products.CreateAsync(input, Ct);

        await products.UpdateAsync(Id, input with { ExpectedRevision = 1, Stock = new Dictionary<string, int> { ["S"] = 2 } }, Ct);
        await products.UpdateAsync(Id, input with { ExpectedRevision = 2, Stock = new Dictionary<string, int> { ["S"] = 2 } }, Ct);
        var history = await products.RevisionsAsync(Id, Ct);

        history[1].Summary.Should().Be("Edited stock");
        history[0].Summary.Should().Be("Saved");
    }

    [Fact]
    public async Task Duplicate_ShouldLeaveTheStockWithItsSource_WhenTheSourceIsTracked()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await harness.Products.CreateAsync(Draft() with { Stock = new Dictionary<string, int> { ["S"] = 3 } }, Ct);

        var copy = await harness.Products.DuplicateAsync(Id, Ct);

        copy.Document.Stock.Should().BeNull();
        copy.Document.Sizes.Should().Equal("S", "M");
        (await harness.Products.GetAsync(Id, Ct)).Document.Stock!["S"].Should().Be(3);
    }

    [Fact]
    public async Task Create_ShouldFindAFreeVariant_WhenAnIdHoldsALongNumberOrMovedToAnotherType()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        await products.CreateAsync(Draft() with { Id = "nimcha-v20261223001", VariantCode = "v20261223" }, Ct);
        var first = await products.CreateAsync(Draft(), Ct);
        await products.UpdateAsync(first.Document.Id, Draft() with { ExpectedRevision = 1, GarmentType = "baska" }, Ct);

        var second = await products.CreateAsync(Draft(), Ct);

        first.Document.Id.Should().Be(Id);
        second.Document.Id.Should().Be("nimcha-v02");
        (await products.DuplicateAsync(second.Document.Id, Ct)).Document.Id.Should().Be("nimcha-v03");
    }

    [Fact]
    public async Task Create_ShouldRefuse_WhenTheIdIsAFixedRoute()
    {
        await using var harness = await CatalogueHarness.CreateAsync();

        var refused = await RefusedAsync(() => harness.Products.CreateAsync(Draft() with { Id = "stock", VariantCode = "v01" }, Ct));

        refused.StatusCode.Should().Be(400);
        refused.Message.Should().Contain("reserved");
    }

    [Fact]
    public async Task AddMedia_ShouldRefuse_WhenTheProductIsFull()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var image = ProductFixtures.Ready().Media[0];
        await SeedAsync(harness, ProductFixtures.Ready() with
        {
            Media = Enumerable.Range(0, 100).Select(number => image with { Id = $"image-{number}", Sha256 = number.ToString("x64") }).ToList(),
        });

        var refused = await RefusedAsync(() => harness.Products.AddMediaAsync(Id, CatalogueHarness.Png(5), "more.png", MediaRole.Photo, 1, Ct));

        refused.StatusCode.Should().Be(400);
        refused.Message.Should().Contain("100 images");
    }

    [Fact]
    public async Task Approval_ShouldBeLifted_WhenTheEditorChangesApprovedWording()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        var input = Input(ProductFixtures.Ready());
        var reworded = input.Locales! with { Uz = ProductFixtures.Approved("Nimcha yangi") };

        var untouched = await harness.Products.UpdateAsync(Id, input with { ExpectedRevision = 1, Notes = "Checked" }, Ct);
        var changed = await harness.Products.UpdateAsync(Id, input with { ExpectedRevision = 2, Locales = reworded }, Ct);
        var approved = await harness.Products.UpdateAsync(Id, input with { ExpectedRevision = 3, Locales = reworded }, Ct);

        untouched.Document.Locales.Uz.Status.Should().Be(LocaleStatus.Approved);
        changed.Document.Locales.Uz.Should().Be(ProductFixtures.Approved("Nimcha yangi") with { Status = LocaleStatus.Draft });
        changed.Document.Locales.For("fr").Status.Should().Be(LocaleStatus.Approved);
        approved.Document.Locales.Uz.Status.Should().Be(LocaleStatus.Approved);
    }

    [Fact]
    public async Task Approval_ShouldBeLifted_WhenTheCopyGridChangesApprovedWording()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        var copy = ProductFixtures.Ready().Locales;
        var french = copy.Additional.ToDictionary();
        french["fr"] = french["fr"] with { Description = "Une veste." };

        var saved = await harness.Products.UpdateCopyAsync(Id, new CopyInput(1, copy with { Additional = french }), Ct);

        saved.Locales.Uz.Status.Should().Be(LocaleStatus.Approved);
        saved.Locales.For("fr").Status.Should().Be(LocaleStatus.Draft);
        saved.Locales.For("fr").Description.Should().Be("Une veste.");
        (await harness.Feed.BuildAsync("fr", Ct)).Products.Should().BeEmpty();
    }

    [Fact]
    public async Task AdditionalLanguage_ShouldGo_WhenItsCopyIsSentAsNothing()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        var copy = ProductFixtures.Ready().Locales;

        var kept = await harness.Products.UpdateCopyAsync(Id, new CopyInput(1, copy with { Additional = new Dictionary<string, ProductLocale>() }), Ct);
        var removed = await harness.Products.UpdateCopyAsync(
            Id,
            new CopyInput(2, copy with { Additional = new Dictionary<string, ProductLocale> { ["fr"] = null!, ["ar"] = ProductLocale.Empty() } }),
            Ct);

        kept.Locales.Additional.Keys.Should().BeEquivalentTo(["fr", "ar"]);
        removed.Locales.Additional.Should().BeEmpty();
    }

    [Fact]
    public async Task Restore_ShouldSayWhatToAdd_WhenTheGarmentTypeLeftTheSettings()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        await products.CreateAsync(Draft() with { GarmentType = "abaya", Id = "robe", VariantCode = "v01" }, Ct);
        await products.UpdateAsync("robe", Draft() with { ExpectedRevision = 1 }, Ct);
        var settings = CatalogueSettings.Default();
        await harness.Settings.SaveAsync(settings with { GarmentTypes = settings.GarmentTypes.Where(type => type.Key != "abaya").ToList() }, 0, Ct);

        var refused = await RefusedAsync(() => products.RestoreAsync("robe", 1, 2, Ct));

        refused.StatusCode.Should().Be(400);
        refused.Message.Should().Be("Cannot restore revision 1: settings no longer have its garment type 'abaya'. Add it there first.");
        (await products.GetAsync("robe", Ct)).Revision.Should().Be(2);
    }

    [Fact]
    public async Task List_ShouldNarrowByEveryFilterTogether_WhenAsked()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var products = harness.Products;
        await products.CreateAsync(Draft() with { Tags = ["kuz"] }, Ct);
        await products.CreateAsync(Draft(), Ct);
        await products.CreateAsync(Draft() with { GarmentType = "baska", Tags = ["kuz"] }, Ct);
        await harness.Collections.SaveAsync(null, new(null, "wave", new("To'lqin", null, null), null, [Id, "baska-v01"], false, 0), Ct);

        (await products.ListAsync(new ProductFilter(null, "nimcha", null, "wave", "kuz"), Ct)).Should().ContainSingle(row => row.Id == Id);
        (await products.ListAsync(new ProductFilter("", " ", "", "", ""), Ct)).Should().HaveCount(3);
        (await products.ListAsync(new ProductFilter(null, null, ProductStatus.Active, null, null), Ct)).Should().BeEmpty();
        (await RefusedAsync(() => products.ListAsync(new ProductFilter(null, null, null, "nothing", null), Ct))).StatusCode.Should().Be(404);
    }

    private static ProductInput Draft() => new()
    {
        GarmentType = "nimcha",
        Sizes = ["S", "M"],
        Locales = new ProductLocales(new ProductLocale(LocaleStatus.Draft, "Nimcha", null, null, null), ProductLocale.Empty(), ProductLocale.Empty()),
    };

    private static ProductInput Input(ProductDocument product) => new()
    {
        GarmentType = product.GarmentType, VariantCode = product.VariantCode, Status = product.Status,
        Locales = product.Locales, Pricing = product.Pricing,
    };

    private static async Task SeedAsync(CatalogueHarness harness, ProductDocument product) =>
        await harness.Get<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(product, 1, harness.Clock.GetUtcNow(), harness.Clock.GetUtcNow()), "Test fixture", Ct);

    private static async Task<CatalogueRejection> RefusedAsync(Func<Task> write) =>
        (await FluentActions.Awaiting(write).Should().ThrowAsync<CatalogueRejection>()).Which;
}
