using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.Policies;

/// <summary>Decides whether every save of an item since a release was made by a build that names nobody.</summary>
/// <remarks>An item the release does not show counts from its first save.</remarks>
public static class EarlierBuildSavePolicy
{
    /// <summary>Tells whether earlier builds alone saved a product since.</summary>
    /// <param name="saves">How far the product was saved.</param>
    /// <param name="shownRevision">The revision the release shows; 0 when it does not show the product.</param>
    public static bool IsSavedByEarlierBuilds(ProductSaves saves, int shownRevision)
    {
        return saves.Revision > shownRevision && saves.NamedRevision <= shownRevision;
    }

    /// <summary>Tells whether earlier builds alone saved the settings since.</summary>
    /// <param name="settings">The settings row.</param>
    /// <param name="shownRevision">The revision the release shows; 0 for the defaults.</param>
    public static bool IsSavedByEarlierBuilds(SettingsRecord settings, int shownRevision)
    {
        return settings.Revision > shownRevision && (settings.SavedByRevision ?? 0) <= shownRevision;
    }

    /// <summary>Tells whether this build never saved a collection, or not since; its revisions can restart.</summary>
    /// <param name="collection">The collection row.</param>
    /// <param name="shown">The save the release shows; null when it does not show the collection.</param>
    public static bool IsSavedByEarlierBuilds(CollectionRecord collection, ReleasedCollectionSource? shown)
    {
        return collection.SavedByRevision is null
            || (shown is not null
                && collection.SavedByRevision == shown.NamedRevision
                && collection.SavedByAtUtc == shown.NamedAt);
    }
}
