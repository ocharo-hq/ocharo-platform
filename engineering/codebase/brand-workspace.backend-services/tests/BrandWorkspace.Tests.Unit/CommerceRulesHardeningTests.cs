using AwesomeAssertions;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Infrastructure.Commerce.Services;
using OcharoBrand.Domain.Brand;
using OcharoCatalogue.Domain.Catalogue.Models;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using Xunit;

namespace BrandWorkspace.Tests.Unit;

/// <summary>Refuses hostile drafts and creative evidence with a validation error, never a crash.</summary>
public sealed class CommerceRulesHardeningTests
{
    [Fact]
    public void Validate_ShouldRefuseANullPriceTier()
    {
        Refused(Product() with { Pricing = new ProductPricing("UZS", "draft", [null!], null) });
    }

    [Fact]
    public void Validate_ShouldRefuseANullReviewIssue()
    {
        Refused(Product() with { Issues = [null!] });
    }

    [Fact]
    public void Validate_ShouldRefuseStockWhoseTotalOverflows()
    {
        Refused(Product() with
        {
            Sizes = ["M", "L"],
            Stock = new Dictionary<string, int> { ["M"] = int.MaxValue, ["L"] = 1 },
        });
    }

    [Fact]
    public void Validate_ShouldRefuseANulInAnyText()
    {
        Refused(Product() with { Notes = "a\0b" });
    }

    [Theory]
    [InlineData("a\0b")]
    [InlineData("")]
    public void CreativeInput_ShouldRefuseAnUnusableSlot(string slot)
    {
        Refused(new Evidence([], [new CreativeMaterial(slot, "library", null, null)]));
    }

    [Fact]
    public void CreativeInput_ShouldRefuseAnOverlongLookId()
    {
        Refused(new Evidence([], [], new string('a', 201)));
    }

    private sealed record Evidence(
        IReadOnlyList<CreativeAssetRelease> Releases,
        IReadOnlyList<CreativeMaterial> Materials,
        string LookId = "look");

    private static void Refused(Evidence evidence)
    {
        var validate = () => CommerceRules.ValidateCreativeInput(new CreativeImportInput(
            Guid.NewGuid(),
            null,
            new("ocharo-studio", "workspace", evidence.LookId, 0),
            evidence.Releases,
            evidence.Materials,
            new(Guid.NewGuid(), new string('a', 64), "image/png"),
            null));

        validate.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    private static void Refused(ProductDocument product)
    {
        var validate = () => CommerceRules.Validate(new CommerceSnapshot
        {
            Slug = "brand",
            Identity = new BrandIdentity { Name = "Brand" },
            Products = [new(product)],
        });

        validate.Should().Throw<AppException>().Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    private static ProductDocument Product() => new()
    {
        Id = "vest",
        GarmentType = "vest",
        VariantCode = "v01",
        Status = "draft",
        Locales = ProductLocales.Empty(),
    };
}
