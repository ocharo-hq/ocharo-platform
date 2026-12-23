using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>A product saved before a rule existed stays editable while it does not move further past it.</summary>
public sealed class ProductLimitTests
{
    private const string LongId = "a-note-whose-id-was-written-before-ids-were-held-to-sixty-four-characters";
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Theory]
    [InlineData("new")]
    [InlineData("bulk")]
    [InlineData("copy")]
    [InlineData("stock")]
    public async Task Update_ShouldBeSaved_WhenTheStoredIdIsAFixedRoute(string id)
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var product = ProductFixtures.Ready() with { Id = id };
        await SeedAsync(harness, product);

        var saved = await harness.Products.UpdateAsync(id, Input(product) with { Notes = "Checked" }, Ct);

        saved.Document.Notes.Should().Be("Checked");
    }

    [Fact]
    public async Task Images_ShouldBeKeptOrRemoved_WhenTheProductAlreadyHasTooMany()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var product = ProductFixtures.Ready() with { Media = Images(CatalogueBounds.MaximumImages + 20) };
        await SeedAsync(harness, product);
        var input = Input(product);
        var all = product.Media.Select(image => new MediaInput(image.Id, image.Role, image.Alt)).ToList();

        var untouched = await harness.Products.UpdateAsync(product.Id, input, Ct);
        var listed = await harness.Products.UpdateAsync(product.Id, input with { ExpectedRevision = 2, Media = all }, Ct);
        var fewer = await harness.Products.UpdateAsync(product.Id, input with { ExpectedRevision = 3, Media = all[..110] }, Ct);
        var more = await RefusedAsync(() => harness.Products.AddMediaAsync(product.Id, CatalogueHarness.Png(5), "more.png", MediaRole.Photo, 4, Ct));

        untouched.Document.Media.Should().HaveCount(120);
        listed.Document.Media.Should().HaveCount(120);
        fewer.Document.Media.Should().HaveCount(110);
        more.StatusCode.Should().Be(400);
    }

    [Fact]
    public async Task Notes_ShouldBeKeptOrResolved_WhenTheProductAlreadyHasTooMany()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var notes = Enumerable.Range(0, CatalogueBounds.MaximumIssues + 20)
            .Select(number => new ReviewIssue($"note-{number}", "fabric", IssueStatus.Resolved, "Confirm fabric"))
            .ToList();
        var product = ProductFixtures.Ready() with { Issues = notes };
        await SeedAsync(harness, product);
        var input = Input(product);

        var untouched = await harness.Products.UpdateAsync(product.Id, input with { Issues = notes }, Ct);
        var fewer = await harness.Products.UpdateAsync(product.Id, input with { ExpectedRevision = 2, Issues = notes[..110] }, Ct);
        var more = await RefusedAsync(() => harness.Products.UpdateAsync(product.Id, input with { ExpectedRevision = 3, Issues = notes[..111] }, Ct));

        untouched.Document.Issues.Should().HaveCount(120);
        fewer.Document.Issues.Should().HaveCount(110);
        more.StatusCode.Should().Be(400);
        more.Message.Should().Contain("review notes");
    }

    [Fact]
    public async Task NoteId_ShouldBeKept_WhenItWasAlreadyTooLong()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var note = new ReviewIssue(LongId, "fabric", IssueStatus.Resolved, "Confirm fabric");
        var product = ProductFixtures.Ready() with { Issues = [note] };
        await SeedAsync(harness, product);
        var input = Input(product);

        var kept = await harness.Products.UpdateAsync(product.Id, input with { Issues = [note with { Question = "Adras?" }] }, Ct);
        var added = await RefusedAsync(() => harness.Products.UpdateAsync(
            product.Id,
            input with { ExpectedRevision = 2, Issues = [note, note with { Id = LongId + "-2" }] },
            Ct));

        kept.Document.Issues.Should().Equal(note with { Question = "Adras?" });
        added.StatusCode.Should().Be(400);
    }

    private static List<ProductMedia> Images(int count)
    {
        var image = ProductFixtures.Ready().Media[0];
        return Enumerable.Range(0, count)
            .Select(number => image with { Id = $"image-{number}", Sha256 = number.ToString("x64") })
            .ToList();
    }

    private static ProductInput Input(ProductDocument product)
    {
        return new ProductInput
        {
            GarmentType = product.GarmentType,
            VariantCode = product.VariantCode,
            Status = product.Status,
            Locales = product.Locales,
            Pricing = product.Pricing,
            ExpectedRevision = 1,
        };
    }

    private static async Task SeedAsync(CatalogueHarness harness, ProductDocument product)
    {
        await harness.Get<ICatalogueRepository>().InsertProductAsync(
            ProductProjections.ToRecord(product, 1, harness.Clock.GetUtcNow(), harness.Clock.GetUtcNow()),
            "Test fixture",
            Ct);
    }

    private static async Task<CatalogueRejection> RefusedAsync(Func<Task> write)
    {
        return (await FluentActions.Awaiting(write).Should().ThrowAsync<CatalogueRejection>()).Which;
    }
}
