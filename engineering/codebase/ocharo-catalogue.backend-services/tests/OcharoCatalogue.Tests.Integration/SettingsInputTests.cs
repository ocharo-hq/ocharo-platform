using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>What a settings save refuses and keeps, and how an unnamed garment language reads.</summary>
public sealed class SettingsInputTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Save_ShouldRefuseNamingTheField_WhenTextOrACountIsOverItsBound()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var defaults = CatalogueSettings.Default();
        var nimcha = defaults.GarmentTypes[0];
        (CatalogueSettings Settings, string Names)[] cases =
        [
            (defaults with { BrandName = new string('b', 81) }, "Brand name"),
            (defaults with { SizePreset = ["S", new string('X', 13)] }, "size preset is longer than 12"),
            (defaults with { SizePreset = Enumerable.Range(1, 21).Select(number => $"{number}").ToList() }, "at most 20 sizes"),
            (defaults with { ContactLines = ["Instagram", new string('c', 201)] }, "Contact line 2"),
            (defaults with { ContactLines = Enumerable.Range(1, 9).Select(number => $"Line {number}").ToList() }, "8 contact lines"),
            (defaults with { PriceNote = new string('p', 601) }, "price note"),
            (defaults with { GarmentTypes = [nimcha with { Key = new string('k', 41) }] }, "Garment key"),
            (defaults with { GarmentTypes = [nimcha with { Uz = new string('u', 121) }] }, "name longer than 120"),
            (defaults with { GarmentTypes = [nimcha with { En = new string('e', 121) }] }, "name longer than 120"),
            (defaults with { GarmentTypes = Enumerable.Range(1, 51).Select(number => nimcha with { Key = $"type-{number}" }).ToList() }, "50 garment types"),
        ];

        foreach (var (settings, names) in cases)
        {
            var refused = (await FluentActions.Awaiting(() => harness.Settings.SaveAsync(settings, 0, Ct))
                .Should().ThrowAsync<CatalogueRejection>(names)).Which;

            refused.StatusCode.Should().Be(400, names);
            refused.Message.Should().Contain(names);
        }

        (await harness.Get<ICatalogueRepository>().FindSettingsAsync(Ct)).Should().BeNull();
    }

    [Theory]
    [InlineData("nimcha\n")]
    [InlineData("nimcha ")]
    [InlineData("Nimcha")]
    public async Task Save_ShouldRefuse_WhenAGarmentKeyIsNotExactlyASlug(string key)
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var settings = CatalogueSettings.Default() with { GarmentTypes = [new GarmentTypeDefinition(key, "Nimcha", "", "")] };

        var refused = (await FluentActions.Awaiting(() => harness.Settings.SaveAsync(settings, 0, Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;

        refused.StatusCode.Should().Be(400);
        refused.Message.Should().Contain("lowercase slug");
    }

    [Theory]
    [InlineData("garmentTypes")]
    [InlineData("sizePreset")]
    [InlineData("contactLines")]
    public async Task Save_ShouldRefuseNamingTheList_WhenItHoldsANull(string list)
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var defaults = CatalogueSettings.Default();
        var settings = list switch
        {
            "garmentTypes" => defaults with { GarmentTypes = [defaults.GarmentTypes[0], null!] },
            "sizePreset" => defaults with { SizePreset = ["S", null!] },
            _ => defaults with { ContactLines = [null!] },
        };

        var refused = (await FluentActions.Awaiting(() => harness.Settings.SaveAsync(settings, 0, Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;

        refused.StatusCode.Should().Be(400);
        refused.Message.Should().Contain(list);
    }

    [Fact]
    public async Task Save_ShouldKeepEveryEntry_WhenEachIsAtItsBound()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var lines = Enumerable.Range(1, 8).Select(number => new string((char)('a' + number), 200)).ToList();
        var settings = CatalogueSettings.Default() with
        {
            SizePreset = [" S ", "", "S", new string('X', 12)],
            ContactLines = [.. lines, "  "],
            PriceNote = new string('p', 600),
        };

        var saved = await harness.Settings.SaveAsync(settings, 0, Ct);

        saved.Settings.SizePreset.Should().Equal("S", new string('X', 12));
        saved.Settings.ContactLines.Should().Equal(lines);
        saved.Settings.PriceNote.Should().HaveLength(600);
    }

    [Theory]
    [InlineData("ru")]
    [InlineData("en")]
    public async Task Feed_ShouldNameTheGarmentInUzbek_WhenTheLocaleNameIsBlank(string locale)
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await harness.Settings.SaveAsync(
            CatalogueSettings.Default() with { GarmentTypes = [new GarmentTypeDefinition("mantiya", "Mantiya", "", "  ")] },
            0,
            Ct);
        var copy = ProductFixtures.Approved("Mantiya");
        var product = ProductFixtures.Ready() with { GarmentType = "mantiya", Locales = new(copy, copy, copy) };
        var now = harness.Clock.GetUtcNow();
        await harness.Get<ICatalogueRepository>().InsertProductAsync(ProductProjections.ToRecord(product, 1, now, now), "Seed", Ct);

        var feed = await harness.Feed.BuildAsync(locale, Ct);

        feed.Products.Should().ContainSingle().Which.GarmentName.Should().Be("Mantiya");
    }
}
