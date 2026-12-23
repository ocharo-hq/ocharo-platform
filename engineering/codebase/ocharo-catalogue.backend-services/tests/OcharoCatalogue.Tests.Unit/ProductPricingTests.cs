using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>The prices a sheet shows, also while its tiers are still unchecked.</summary>
public sealed class ProductPricingTests
{
    [Fact]
    public void Prices_ShouldBeTheSinglePieceAndTheTenPiece_WhenTheTiersAreWhole()
    {
        var pricing = Sheet(new PriceTier(10, null, 190_000), new PriceTier(1, 9, 250_000));

        pricing.RetailPrice.Should().Be(250_000);
        pricing.WholesalePrice.Should().Be(190_000);
    }

    [Fact]
    public void Prices_ShouldPassOverAnEmptyTier_WhenOneIsNull()
    {
        var pricing = Sheet(null!, new PriceTier(1, 9, 250_000));

        pricing.RetailPrice.Should().Be(250_000);
        pricing.WholesalePrice.Should().BeNull();
    }

    [Fact]
    public void WholesalePrice_ShouldBeTheTenPieceBand_WhenAnotherBandIsCheaper()
    {
        var pricing = Sheet(new PriceTier(1, 9, 0), new PriceTier(10, 49, 110_000), new PriceTier(50, null, 90_000));

        pricing.WholesalePrice.Should().Be(110_000);
        pricing.LowestPrice.Should().Be(0);
    }

    [Fact]
    public void Prices_ShouldBeNone_WhenNoTierHoldsOne()
    {
        foreach (var pricing in new[] { Sheet(), Sheet(null!, null!), new ProductPricing("UZS", PricingStatus.Draft, null!, null) })
        {
            pricing.RetailPrice.Should().BeNull();
            pricing.WholesalePrice.Should().BeNull();
            pricing.LowestPrice.Should().BeNull();
        }
    }

    private static ProductPricing Sheet(params PriceTier[] tiers)
    {
        return new ProductPricing("UZS", PricingStatus.Draft, tiers, null);
    }
}
