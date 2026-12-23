using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

namespace OcharoCatalogue.Tests.Unit;

/// <summary>Which saves a boot may show the public: those no person and no host of this build made.</summary>
public sealed class EarlierBuildSavePolicyTests
{
    private static readonly DateTimeOffset Saved = new(2026, 12, 23, 9, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(3, 0, 0, true)]
    [InlineData(3, 2, 0, false)]
    [InlineData(3, 0, 3, false)]
    [InlineData(3, 2, 2, true)]
    [InlineData(3, 3, 2, false)]
    [InlineData(4, 3, 2, false)]
    public void Product_ShouldCount_WhenNobodyIsNamedSinceTheShownRevision(int revision, int named, int shown, bool isSaved)
    {
        EarlierBuildSavePolicy.IsSavedByEarlierBuilds(new ProductSaves("nimcha-v01", revision, named), shown).Should().Be(isSaved);
    }

    [Theory]
    [InlineData(1, null, 0, true)]
    [InlineData(2, 1, 0, false)]
    [InlineData(2, null, 2, false)]
    [InlineData(4, 2, 2, true)]
    [InlineData(4, 3, 2, false)]
    public void Settings_ShouldCount_WhenNobodyIsNamedSinceTheShownRevision(int revision, int? named, int shown, bool isSaved)
    {
        var settings = new SettingsRecord { Revision = revision, SavedByRevision = named };

        EarlierBuildSavePolicy.IsSavedByEarlierBuilds(settings, shown).Should().Be(isSaved);
    }

    [Fact]
    public void Collection_ShouldCount_OnlyUntilThisBuildSavesItOnceMore()
    {
        var shown = new ReleasedCollectionSource(Saved, 0, 2, Saved, []);

        IsSaved(null, null, shown).Should().BeTrue("nobody ever saved it here");
        IsSaved(null, null, null).Should().BeTrue();
        IsSaved(2, Saved, shown).Should().BeTrue("the last person's save is the one the release shows");
        IsSaved(3, Saved.AddDays(1), shown).Should().BeFalse();
        IsSaved(2, Saved.AddDays(1), shown).Should().BeFalse("revisions start over when an id is used again");
        IsSaved(1, Saved, null).Should().BeFalse("the release does not show what the person saved");
    }

    private static bool IsSaved(int? named, DateTimeOffset? namedAt, ReleasedCollectionSource? shown)
    {
        var collection = new CollectionRecord { Id = "spring", Revision = 9, SavedByRevision = named, SavedByAtUtc = namedAt };
        return EarlierBuildSavePolicy.IsSavedByEarlierBuilds(collection, shown);
    }
}
