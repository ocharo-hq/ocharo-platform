using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Mappers;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>Which prices of a sheet a visitor sees; the editor keeps 0 for a band that is not set.</summary>
public sealed class PublicPriceTests
{
    [Fact]
    public void Wholesale_ShouldBeTheTenPieceBand_WhenAnotherBandIsCheaper()
    {
        var pricing = Map(new PriceTier(1, 9, 130_000), new PriceTier(10, 49, 110_000), new PriceTier(50, null, 90_000));

        pricing!.Retail.Should().Be(130_000);
        pricing.Wholesale.Should().Be(110_000);
        pricing.Tiers.Should().HaveCount(3);
    }

    [Fact]
    public void Pricing_ShouldLeaveOutABand_WhenItsPriceIsNotSet()
    {
        var noRetail = Map(new PriceTier(1, 9, 0), new PriceTier(10, null, 100_000));
        var noWholesale = Map(new PriceTier(1, 9, 130_000), new PriceTier(10, null, 0));

        noRetail!.Retail.Should().BeNull();
        noRetail.Wholesale.Should().Be(100_000);
        noRetail.Tiers.Should().Equal(new PriceTier(10, null, 100_000));
        noWholesale!.Retail.Should().Be(130_000);
        noWholesale.Wholesale.Should().BeNull();
        noWholesale.Tiers.Should().Equal(new PriceTier(1, 9, 130_000));
    }

    [Fact]
    public void Pricing_ShouldBeNone_WhenNoBandHasAPrice()
    {
        Map(new PriceTier(1, 9, 0), new PriceTier(10, null, 0)).Should().BeNull();
    }

    private static PublicPricing? Map(params PriceTier[] tiers)
    {
        var product = ProductFixtures.Ready() with { Pricing = ProductFixtures.Prices() with { Tiers = tiers } };
        return PublicProductMapper.ToPublic(product, 1, DateTimeOffset.UtcNow, "fr", new Dictionary<string, GarmentTypeDefinition>())
            .Pricing;
    }
}
