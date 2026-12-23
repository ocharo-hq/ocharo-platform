using System.Text.Json.Nodes;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>An import keeps what the catalogue added to a product, and one bad record never stops the others.</summary>
public sealed class WorkspaceImportRuleTests : IDisposable
{
    private const string Id = "nimcha-v06";
    private static readonly CancellationToken Ct = CancellationToken.None;
    private readonly string source = Path.Combine(Path.GetTempPath(), "ocharo-catalogue-source", Guid.NewGuid().ToString("N"));

    public WorkspaceImportRuleTests()
    {
        CatalogueHarness.WriteWorkspaceProduct(source, Id, "nimcha", 110_000, 60_000, 20);
    }

    public void Dispose()
    {
        Directory.Delete(source, true);
    }

    [Fact]
    public async Task Reimport_ShouldKeepWhatTheCatalogueAdded_WhenTheRecordChanged()
    {
        await using var harness = await CatalogueHarness.CreateAsync(source);
        var products = harness.Products;
        await harness.Importer.ImportAsync(new ImportInput(), Ct);
        var imported = (await products.GetAsync(Id, Ct)).Document;
        var turkish = new ProductLocale(LocaleStatus.Approved, "Yelek", null, null, null);
        await products.UpdateAsync(Id, Input(imported) with
        {
            ExpectedRevision = 1,
            Sizes = ["S", "M", "XXL"],
            Stock = new Dictionary<string, int> { ["S"] = 2, ["XXL"] = 1 },
            MadeToOrder = true,
            Locales = imported.Locales with { Additional = new Dictionary<string, ProductLocale> { ["tr"] = turkish } },
            Media =
            [
                new MediaInput(imported.Media[1].Id, MediaRole.Detail, "Seam", true, "detail"),
                new MediaInput(imported.Media[0].Id, imported.Media[0].Role, "Front", false),
            ],
            Issues = [.. imported.Issues, new ReviewIssue("", "fabric", IssueStatus.Open, "Ask the atelier")],
        }, Ct);
        Edit(Id, record => record["pricing"]!["tiers"]![0]!["unit_price"] = 120_000);

        var report = await harness.Importer.ImportAsync(new ImportInput(UpdateExisting: true), Ct);
        var after = (await products.GetAsync(Id, Ct)).Document;

        report.Updated.Should().Be(1);
        after.Pricing!.RetailPrice.Should().Be(120_000);
        after.Stock.Should().BeEquivalentTo(new Dictionary<string, int> { ["S"] = 2, ["M"] = 0, ["L"] = 0, ["XXL"] = 1 });
        after.Sizes.Should().Equal("S", "M", "L", "XXL");
        after.MadeToOrder.Should().BeTrue();
        after.Locales.For("tr").Should().Be(turkish);
        after.Media.Select(image => (image.Id, image.Role, image.Alt, image.IsActive, image.Group)).Should().Equal(
            (imported.Media[1].Id, MediaRole.Detail, "Seam", true, "detail"),
            (imported.Media[0].Id, imported.Media[0].Role, "Front", false, null));
        after.Media.Select(image => image.SourcePath).Should().Equal(imported.Media[1].SourcePath, imported.Media[0].SourcePath);
        after.Issues.Should().HaveCount(3).And.Contain(issue => issue.Question == "Ask the atelier");
    }

    [Fact]
    public async Task Reimport_ShouldLiftTheApproval_WhenTheRecordRewordsApprovedCopy()
    {
        await using var harness = await CatalogueHarness.CreateAsync(source);
        Edit(Id, record =>
        {
            record["locales"]!["uz"]!["status"] = "approved";
            record["locales"]!["ru"]!["status"] = "approved";
        });
        await harness.Importer.ImportAsync(new ImportInput(), Ct);
        Edit(Id, record => record["locales"]!["ru"]!["name"] = "Жилет новый");

        var report = await harness.Importer.ImportAsync(new ImportInput(UpdateExisting: true), Ct);
        var after = (await harness.Products.GetAsync(Id, Ct)).Document.Locales;

        after.Uz.Status.Should().Be(LocaleStatus.Approved);
        after.Ru.Status.Should().Be(LocaleStatus.Draft);
        after.Ru.Name.Should().Be("Жилет новый");
        report.Warnings.Should().ContainSingle(warning => warning.StartsWith($"{Id}: ru copy is a draft again", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Import_ShouldBringTheOthersAndNameEachFolder_WhenARecordIsBad()
    {
        Record("array-v01", "[]");
        Record("broken-v01", "{");
        Record("Bad Name", File.ReadAllText(RecordPath(Id)));
        Record("dollar-v01", null, record => record["pricing"]!["currency"] = "USD");
        Record("overlap-v01", null, record => record["pricing"]!["tiers"]![0]!["maximum_quantity"] = 12);
        Record("text-v01", null, record => record["pricing"]!["tiers"]![0]!["minimum_quantity"] = "one");
        Record("twice-v01", """{"id":"twice-v01","id":"twice-v01"}""");
        Record("half-v01", """{"locales":{"uz":{"name":"\ud800"}}}""");
        Record(new string('a', 65), null);
        File.WriteAllText(Path.Combine(source, Id, "references", "notes.jpg"), "not an image at all");
        Edit(Id, record => record["assets"]!["source_images"] = new JsonArray("references/notes.jpg", "../../outside.png", "a\0b.png"));
        await using var harness = await CatalogueHarness.CreateAsync(source);

        var report = await harness.Importer.ImportAsync(new ImportInput(), Ct);

        report.Scanned.Should().Be(10);
        report.Created.Should().Be(1);
        report.ImagesStored.Should().Be(2);
        (await harness.Products.ListAsync(new ProductFilter(null, null, null, null, null), Ct)).Should().ContainSingle(row => row.Id == Id);
        foreach (var name in new[] { "array-v01", "broken-v01", "Bad Name", "dollar-v01", "overlap-v01", "text-v01", "twice-v01", "half-v01", new string('a', 65) })
            report.Warnings.Should().ContainSingle(warning => warning.StartsWith($"{name}: ", StringComparison.Ordinal));
        report.Warnings.Should().Contain(warning => warning.StartsWith($"{Id}: image references/notes.jpg left out", StringComparison.Ordinal));
        report.Warnings.Should().Contain($"{Id}: missing image ../../outside.png");
    }

    [Fact]
    public async Task Import_ShouldNameTheRecordAndGoOn_WhenItsTypeAndLookAreNotInSettings()
    {
        CatalogueHarness.WriteWorkspaceProduct(source, "palto-v01", "palto", 110_000, 60_000, 60);
        await using var harness = await CatalogueHarness.CreateAsync(source);
        var settings = CatalogueSettings.Default();
        await harness.Settings.SaveAsync(settings with { GarmentTypes = settings.GarmentTypes.Where(type => type.Key != "look").ToList() }, 0, Ct);

        var report = await harness.Importer.ImportAsync(new ImportInput(), Ct);

        report.Created.Should().Be(1);
        report.Warnings.Should().Contain("palto-v01: not imported. Garment type 'palto' is not in settings. Add it there, then import again.");
    }

    [Fact]
    public async Task Reimport_ShouldKeepTheTypeTheCatalogueGave_WhenTheRecordNamesAnUnknownOne()
    {
        CatalogueHarness.WriteWorkspaceProduct(source, "palto-v01", "palto", 110_000, 60_000, 60);
        await using var harness = await CatalogueHarness.CreateAsync(source);
        await harness.Importer.ImportAsync(new ImportInput(), Ct);
        var filed = (await harness.Products.GetAsync("palto-v01", Ct)).Document;
        await harness.Products.UpdateAsync("palto-v01", Input(filed) with { ExpectedRevision = 1, GarmentType = "abaya" }, Ct);
        Edit("palto-v01", record => record["sizes"] = new JsonArray("M"));

        await harness.Importer.ImportAsync(new ImportInput(UpdateExisting: true), Ct);
        var after = (await harness.Products.GetAsync("palto-v01", Ct)).Document;

        filed.GarmentType.Should().Be("look");
        after.GarmentType.Should().Be("abaya");
        after.Sizes.Should().Equal("M");
    }

    [Fact]
    public async Task Import_ShouldNotNameThePath_WhenTheConfiguredFolderIsGone()
    {
        var gone = Path.Combine(source, "gone");
        await using var harness = await CatalogueHarness.CreateAsync(gone);

        var refused = (await FluentActions.Awaiting(() => harness.Importer.ImportAsync(new ImportInput(), Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;

        refused.StatusCode.Should().Be(404);
        refused.Message.Should().NotContain(gone);
    }

    private static ProductInput Input(ProductDocument product) => new()
    {
        GarmentType = product.GarmentType, VariantCode = product.VariantCode, Status = product.Status, SortOrder = product.SortOrder,
        Sizes = product.Sizes, Locales = product.Locales, Pricing = product.Pricing, Issues = product.Issues,
    };

    private string RecordPath(string id) => Path.Combine(source, id, $"och-{id}.json");

    private void Edit(string id, Action<JsonNode> change)
    {
        var record = JsonNode.Parse(File.ReadAllText(RecordPath(id)))!;
        change(record);
        File.WriteAllText(RecordPath(id), record.ToJsonString());
    }

    /// <summary>Writes a record with the given text, or the good record's own when none.</summary>
    private void Record(string id, string? json, Action<JsonNode>? change = null)
    {
        Directory.CreateDirectory(Path.Combine(source, id));
        File.WriteAllText(RecordPath(id), json ?? File.ReadAllText(RecordPath(Id)));
        if (change is not null) Edit(id, change);
    }
}
