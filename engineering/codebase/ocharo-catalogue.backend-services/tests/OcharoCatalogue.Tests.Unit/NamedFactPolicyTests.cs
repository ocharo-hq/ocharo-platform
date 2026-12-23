using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>A person's words and prices that an earlier build's save would newly show the public.</summary>
public sealed class NamedFactPolicyTests
{
    private static readonly ProductDocument Shown = ProductFixtures.Ready() with { Sizes = ["S"] };

    [Theory]
    [InlineData("approved draft")]
    [InlineData("confirmed price")]
    [InlineData("image let out")]
    [InlineData("counted stock")]
    [InlineData("size")]
    [InlineData("description")]
    public void Save_ShouldShowAPersonsFact_WhenItLetsOutWhatThePersonHeld(string what)
    {
        var second = Shown.Media[0] with { Id = "back", Sha256 = new string('b', 64), IsActive = false };
        var draft = ProductFixtures.Prices(PricingStatus.Draft);
        var stock = new Dictionary<string, int> { ["S"] = 3 };
        var (before, after) = what switch
        {
            "approved draft" => (Shown, With(Shown.Locales with { En = Shown.Locales.En with { Status = LocaleStatus.Approved } })),
            "confirmed price" => (Shown with { Pricing = draft }, Shown),
            "image let out" => (
                Shown with { Media = [Shown.Media[0], second] },
                Shown with { Media = [Shown.Media[0], second with { IsActive = true }] }),
            "counted stock" => (Shown with { MadeToOrder = true, Stock = stock }, Shown with { Stock = stock }),
            "size" => (Shown, Shown with { Sizes = ["S", "XL"] }),
            _ => (Shown, With(Shown.Locales with { Uz = Shown.Locales.Uz with { Description = "Held" } })),
        };
        ProductDocument[] named =
        [
            before with
            {
                Sizes = ["XL"],
                Locales = before.Locales with
                {
                    Ru = new(LocaleStatus.Draft, null, null, null, null),
                    Uz = Shown.Locales.Uz with { Description = "Held" },
                },
            },
        ];

        NamedFactPolicy.IsNewlyShown(before, after, named).Should().BeTrue();
        NamedFactPolicy.IsNewlyShown(before, after, []).Should().BeFalse("no person saved it");

        static ProductDocument With(ProductLocales locales) => Shown with { Locales = locales };
    }

    [Fact]
    public void Save_ShouldShowNoPersonsFact_WhenItChangesOrTakesOffWhatIsPublic()
    {
        var saved = Shown with
        {
            Sizes = [],
            Notes = "Call the tailor",
            Pricing = ProductFixtures.Prices() with { Tiers = [new(1, 9, 140_000), new(10, null, 100_000)] },
            Locales = Shown.Locales with { Uz = ProductFixtures.Approved("Kamzul") },
        };

        NamedFactPolicy.IsNewlyShown(Shown, saved, [Shown]).Should().BeFalse();
        NamedFactPolicy.IsNewlyShown(Shown, Shown with { Status = ProductStatus.Archived }, [Shown]).Should().BeFalse();
    }
}
