using System.Text.Json;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.Validators;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>Which numbers a design may hold: those the design list can read back out of PostgreSQL.</summary>
public sealed class DesignNumberTests
{
    [Theory]
    [InlineData("1e-20000")]
    [InlineData("0e-20000")]
    [InlineData("0e99999999999")]
    [InlineData("-1E-401")]
    [InlineData("1e13")]
    public void Validate_ShouldRefuse_WhenANumberIsOutOfReach(string number)
    {
        FluentActions.Invoking(() => Validate(number)).Should().Throw<AppException>()
            .Which.Error.Type.Should().Be(AppErrorType.Validation);
    }

    [Fact]
    public void Validate_ShouldRefuse_WhenANumberHasThousandsOfDigits()
    {
        FluentActions.Invoking(() => Validate("0." + new string('0', 17_000) + "1")).Should().Throw<AppException>();
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-12.5")]
    [InlineData("5e-324")]
    [InlineData("1.7976931348623157e+5")]
    [InlineData("0.30000000000000004")]
    [InlineData("1e12")]
    public void Validate_ShouldAccept_WhenABrowserWritesTheNumber(string number)
    {
        Validate(number).GetProperty("zoom").GetRawText().Should().Be(number);
    }

    private static JsonElement Validate(string number)
    {
        var snapshot = """
            {
              "schemaVersion": 1, "kind": "catalogue", "templateId": "blank", "locale": "en", "zoom": NUMBER,
              "catalogue": {
                "slug": "spring", "description": "", "isActive": true,
                "outputs": { "web": true, "pdf": false },
                "web": { "theme": "grid", "pages": [] }
              },
              "pages": []
            }
            """.Replace("NUMBER", number, StringComparison.Ordinal);
        return CatalogueDesignValidator.Validate(new CatalogueDesignInput("Spring", JsonElement.Parse(snapshot)));
    }
}
