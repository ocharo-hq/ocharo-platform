using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>What a product save accepts, how it names a change, and which variant comes next.</summary>
public sealed class ProductRuleTests
{
    private static readonly ProductInput Input = new() { GarmentType = "nimcha", VariantCode = "v01", Sizes = ["S", "M"] };

    [Theory]
    [InlineData(new[] { "nimcha-v01", "nimcha-v02" }, "v03")]
    [InlineData(new string[0], "v01")]
    [InlineData(new[] { "nimcha-v02", "nimcha-v20261223001" }, "v03")]
    [InlineData(new[] { "nimcha-v02", "nimcha-v2x", "nimcha-v", "baska-v09" }, "v03")]
    public void NextVariant_ShouldFollowTheHighestOfTheFamily_WhateverOtherIdsLookLike(string[] ids, string expected)
    {
        ProductVariants.Next(ids, "nimcha").Should().Be(expected);
    }

    [Fact]
    public void History_ShouldSaySaved_WhenOnlyTheObjectsAreNew()
    {
        var stored = ProductFixtures.Ready() with { Stock = new Dictionary<string, int> { ["S"] = 1 } };
        var same = stored with
        {
            Locales = stored.Locales with { Additional = stored.Locales.Additional.ToDictionary() },
            Stock = stored.Stock.ToDictionary(),
        };

        ProductHistoryLines.Describe(stored, same).Should().Be("Saved");
    }

    [Fact]
    public void History_ShouldNameEachField_WhenItChanged()
    {
        var before = ProductFixtures.Ready();
        var changes = new Dictionary<string, ProductDocument>
        {
            ["Edited stock"] = before with { Stock = new Dictionary<string, int> { ["S"] = 1 } },
            ["Edited notes"] = before with { Notes = "Call the atelier" },
            ["Edited order"] = before with { SortOrder = 7 },
            ["Edited garment type"] = before with { GarmentType = "baska" },
            ["Edited variant"] = before with { VariantCode = "v02" },
            ["Edited design family"] = before with { DesignId = "spring" },
            ["Edited fabric"] = before with { FabricCodes = ["adras"] },
            ["Edited decoration"] = before with { DecorationCodes = ["trim"] },
            ["Edited copy"] = before with { Locales = before.Locales with { Additional = new Dictionary<string, ProductLocale>() } },
        };

        foreach (var (line, after) in changes)
            ProductHistoryLines.Describe(before, after).Should().Be(line);
        ProductHistoryLines.Describe(before, before with { MadeToOrder = true, Tags = ["kuz"] }).Should().Be("Edited stock, tags");
    }

    [Fact]
    public void Input_ShouldBeRefused_WhenAListIsLongerThanItsBound()
    {
        var note = new ReviewIssue("", "fabric", IssueStatus.Open, "Confirm fabric");
        var image = ProductFixtures.Ready().Media[0];
        var images = Enumerable.Range(0, CatalogueBounds.MaximumImages + 1).Select(number => image with { Id = $"image-{number}" }).ToList();
        var listed = images.Select(item => new MediaInput(item.Id, item.Role, null)).ToList();

        Refused(Input with { Issues = [.. Enumerable.Repeat(note, CatalogueBounds.MaximumIssues + 1)] }).Should().Contain("review notes");
        Refused(Input with { Media = listed }, ProductCurrentParts.None with { Media = images[..^1] }).Should().Contain("images");
        Refused(Input with { Issues = [note with { Id = new string('a', CatalogueBounds.MaximumIdLength + 1) }] }).Should().Contain("longer");
    }

    [Fact]
    public void Input_ShouldBeRefused_WhenAListHoldsNothingWhereAnItemBelongs()
    {
        Refused(Input with { Sizes = [null!] }).Should().Contain("size");
        Refused(Input with { Tags = ["kuz", null!] }).Should().Contain("tag");
        Refused(Input with { Issues = [null!] }).Should().Contain("review note");
        Refused(Input with { Media = [null!] }).Should().Contain("images");
        Refused(Input with { Media = [new MediaInput(null!, MediaRole.Cutout, null)] }).Should().Contain("images");
        Refused(Input with { Pricing = ProductFixtures.Prices() with { Tiers = [null!] } }).Should().Contain("tier");
    }

    [Theory]
    [InlineData("stock")]
    [InlineData("copy")]
    [InlineData("new")]
    [InlineData("bulk")]
    public void Input_ShouldBeRefused_WhenItsIdIsAFixedRoute(string id)
    {
        FluentActions.Invoking(() => ProductInputNormalizer.RequireFreeId(id))
            .Should().Throw<AppException>().Which.Error.Message.Should().Contain("reserved");
    }

    [Fact]
    public void Tiers_ShouldNameTheRuleTheyBreak_WhenMalformed()
    {
        ProductPublicationEligibility.TierProblem([new(0, 9, 1)]).Should().Contain("quantity 1");
        ProductPublicationEligibility.TierProblem([new(5, 4, 1)]).Should().Contain("below its minimum");
        ProductPublicationEligibility.TierProblem([new(1, null, CatalogueBounds.MaximumUnitPrice + 1)]).Should().Contain("out of range");
        ProductPublicationEligibility.TierProblem([new(1, null, 2), new(10, null, 1)]).Should().Contain("overlap");
        ProductPublicationEligibility.TierProblem([new(1, 9, 2), new(10, null, 1)]).Should().BeNull();
        ProductPublicationEligibility.ValidTiers([]).Should().BeFalse();
        ProductPublicationEligibility.ValidTiers(null).Should().BeFalse();
    }

    private static string Refused(ProductInput input, ProductCurrentParts? parts = null) =>
        FluentActions.Invoking(() => ProductInputNormalizer.ToDocument(input, "nimcha-v01", CatalogueSettings.Default(), parts ?? ProductCurrentParts.None))
            .Should().Throw<AppException>().Which.Error.Message;
}
