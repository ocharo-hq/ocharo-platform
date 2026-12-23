using OcharoCatalogue.Application.Catalogue.Core.Constants;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>The one slug rule of ids, keys and addresses.</summary>
public sealed class CatalogueSlugTests
{
    [Theory]
    [InlineData("nimcha-v01", true)]
    [InlineData("a", true)]
    [InlineData("nimcha-v01\n", false)]
    [InlineData("Nimcha", false)]
    [InlineData("nimcha--v01", false)]
    [InlineData("-nimcha", false)]
    [InlineData("", false)]
    public void IsValid_ShouldAcceptOnlyHyphenJoinedLowercaseWords(string value, bool valid)
    {
        CatalogueSlug.IsValid(value).Should().Be(valid);
    }
}
