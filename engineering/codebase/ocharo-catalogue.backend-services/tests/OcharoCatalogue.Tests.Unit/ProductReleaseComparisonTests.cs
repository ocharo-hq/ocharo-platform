using OcharoCatalogue.Application.Catalogue.ProductReleases.Hashers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Mappers;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>What a publish is said to change, and what of it a person has to agree to.</summary>
public sealed class ProductReleaseComparisonTests
{
    private static readonly DateTimeOffset Saved = new(2026, 12, 23, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Nothing_ShouldChange_WhenOnlyTheRevisionAndPrivateFactsMoved()
    {
        var before = Snapshot([ProductFixtures.Ready()]);
        var after = before with
        {
            Products = [Release(ProductFixtures.Ready() with { Notes = "Call the tailor" }, 9, Saved.AddDays(3))],
        };

        var difference = ProductReleaseComparison.Compare(before, after);

        difference.HasChanges.Should().BeFalse();
        ProductReleaseFingerprint.Create(null, after).Should().Be(ProductReleaseFingerprint.Create(null, before));
    }

    [Fact]
    public void Fingerprint_ShouldDiffer_WhenAReaderOrTheLiveReleaseDoes()
    {
        var snapshot = Snapshot([ProductFixtures.Ready()]);
        var live = Guid.NewGuid();

        ProductReleaseFingerprint.Create(live, snapshot).Should().NotBe(ProductReleaseFingerprint.Create(null, snapshot));
        ProductReleaseFingerprint.Create(live, snapshot with { PriceNote = "Ask us" })
            .Should().NotBe(ProductReleaseFingerprint.Create(live, snapshot));
    }

    [Theory]
    [InlineData("pricing")]
    [InlineData("copy")]
    [InlineData("images")]
    [InlineData("sizes")]
    [InlineData("tags")]
    [InlineData("availability")]
    public void ChangedProduct_ShouldNameWhatReadsDifferently_WhenOnePartIsEdited(string field)
    {
        var ready = ProductFixtures.Ready() with { Sizes = ["S"], Stock = new Dictionary<string, int> { ["S"] = 1 } };
        var edited = field switch
        {
            "pricing" => ready with { Pricing = ProductFixtures.Prices() with { Wording = "Per piece" } },
            "copy" => ready with { Locales = ready.Locales with { Uz = ProductFixtures.Approved("Kamzul") } },
            "images" => ready with { Media = [ready.Media[0] with { Alt = "Back" }] },
            "sizes" => ready with { Sizes = ["S", "M"] },
            "tags" => ready with { Tags = ["kuz"] },
            _ => ready with { Stock = new Dictionary<string, int> { ["S"] = 0 } },
        };

        var difference = ProductReleaseComparison.Compare(Snapshot([ready]), Snapshot([edited]));

        difference.Products.Changed.Should().ContainSingle().Which.Fields.Should().Equal(field);
        difference.Removals.Should().BeEmpty();
    }

    [Fact]
    public void CountOnHand_ShouldNotBeAChange_WhileTheSizeStaysAvailable()
    {
        ProductDocument Stocked(int pieces) =>
            ProductFixtures.Ready() with { Sizes = ["S"], Stock = new Dictionary<string, int> { ["S"] = pieces } };

        ProductReleaseComparison.Compare(Snapshot([Stocked(5)]), Snapshot([Stocked(2)])).HasChanges.Should().BeFalse();
    }

    [Fact]
    public void Languages_ShouldBeNamed_WhenAProductEntersOneAndLeavesAnother()
    {
        var ready = ProductFixtures.Ready();
        var next = ready with
        {
            Locales = ready.Locales with
            {
                En = ProductFixtures.Approved("Vest"),
                Additional = new Dictionary<string, ProductLocale>(),
            },
        };

        var difference = ProductReleaseComparison.Compare(Snapshot([ready]), Snapshot([next]));

        var change = difference.Products.Changed.Should().ContainSingle().Subject;
        change.AddedLocales.Should().Equal("en");
        change.RemovedLocales.Should().Equal("fr");
        change.Fields.Should().BeEmpty();
        difference.Removals.Should().Equal("every product in fr", "product 'Nimcha' (nimcha-v01) in fr");
    }

    [Fact]
    public void Order_ShouldBeAFeedChange_OnlyWhenKeptProductsSwapPlaces()
    {
        var (first, second, third) = (Named("nimcha-v01"), Named("nimcha-v02"), Named("nimcha-v03"));

        var swapped = ProductReleaseComparison.Compare(Snapshot([first, second]), Snapshot([second, first]));
        var inserted = ProductReleaseComparison.Compare(Snapshot([first, third]), Snapshot([first, second, third]));

        swapped.Feed.Should().Equal("order");
        swapped.Products.Changed.Should().BeEmpty();
        inserted.Feed.Should().BeEmpty();
        inserted.Products.Added.Should().ContainSingle(product => product.Id == "nimcha-v02");
    }

    [Fact]
    public void CollectionLeaving_ShouldAskForAgreement_WhenItsProductsStay()
    {
        var spring = new ReleasedCollection("spring", new CollectionNames("Bahor", null, null), null, ["nimcha-v01"]);
        var before = Snapshot([ProductFixtures.Ready()]) with { Collections = [spring] };

        var difference = ProductReleaseComparison.Compare(before, before with { Collections = [] });

        difference.Collections.Removed.Should().ContainSingle(collection => collection.Name == "Bahor");
        difference.Removals.Should().Equal("collection 'Bahor' (spring)");
    }

    [Fact]
    public void FirstRelease_ShouldNeedAProduct_ToBeAChange()
    {
        ProductReleaseComparison.Compare(null, Snapshot([])).HasChanges.Should().BeFalse();
        ProductReleaseComparison.Compare(null, Snapshot([ProductFixtures.Ready()])).Products.Added.Should().ContainSingle()
            .Which.AddedLocales.Should().Equal("uz", "fr");
    }

    private static ProductDocument Named(string id)
    {
        return ProductFixtures.Ready() with { Id = id, VariantCode = id[^3..] };
    }

    private static ReleasedProduct Release(ProductDocument product, int revision, DateTimeOffset savedAt)
    {
        return ReleasedProductMapper.ToReleased(product, revision, savedAt);
    }

    private static ProductReleaseSnapshot Snapshot(IReadOnlyList<ProductDocument> products)
    {
        return new ProductReleaseSnapshot(
            "Ocharo",
            "UZS",
            null,
            CatalogueSettings.Default().GarmentTypes,
            [],
            products.Select(product => Release(product, 1, Saved)).ToArray());
    }
}
