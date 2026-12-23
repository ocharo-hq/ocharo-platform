using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Tests.Unit;

public sealed class GarmentTypeDefinitionTests
{
    [Theory]
    [InlineData("ru", "Жилет", "Жилет")]
    [InlineData("ru", "", "Nimcha")]
    [InlineData("ru", "  ", "Nimcha")]
    [InlineData("en", "Vest", "Vest")]
    [InlineData("en", "", "Nimcha")]
    public void For_ShouldFallBackToUzbek_WhenTheLocaleNameIsBlank(string locale, string name, string expected)
    {
        var garment = new GarmentTypeDefinition("nimcha", "Nimcha", name, name);

        garment.For(locale).Should().Be(expected);
    }
}
