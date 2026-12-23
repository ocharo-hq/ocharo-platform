using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Enums;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;

namespace OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

/// <summary>Provides the release a boot may make: all that is saved, or the live one without what was hidden.</summary>
/// <remarks>The rule and its reasons are in <c>ProductReleases.md</c>.</remarks>
public sealed class EarlierBuildDraftService(ICatalogueRepository repository, IProductReleaseRepository releases)
{
    /// <summary>Finds the release; null when only a person may make the next one.</summary>
    /// <param name="live">The live release; null before the first one.</param>
    /// <param name="saved">The release of all that is saved, read before this call.</param>
    /// <param name="ct">The token that cancels the read.</param>
    public async Task<ProductReleaseDraft?> FindAsync(
        LatestProductRelease? live,
        ProductReleaseDraft saved,
        CancellationToken ct)
    {
        var sources = live is null
            ? ProductReleaseSources.None
            : await releases.FindSourcesAsync(live.Release.Id, ct);
        if (sources is null)
        {
            return null;
        }

        // Read after the saved state, so every person's save it shows is among them.
        var since = (await repository.GetPersonSavesAsync(ct)).Except(sources.PersonSaves).ToArray();
        if (since.Length == 0 && sources.PutBack is null)
        {
            return saved;
        }

        return live is null
            ? null
            : new ProductReleaseDraft(
                await WithoutHiddenAsync(
                    live.Snapshot,
                    saved.Snapshot,
                    sources.PutBack,
                    since,
                    ct),
                sources);
    }

    private async Task<ProductReleaseSnapshot> WithoutHiddenAsync(
        ProductReleaseSnapshot live,
        ProductReleaseSnapshot saved,
        ProductReleaseHolds? putBack,
        IReadOnlyList<PersonSave> since,
        CancellationToken ct)
    {
        var products = await HiddenByEarlierBuildsAsync(
            live.Products.Select(product => product.Id),
            saved.Products.Select(product => product.Id).Concat(putBack?.ProductIds ?? []),
            id => IsProductHiddenByPersonAsync(id, since, ct));
        var collections = await HiddenByEarlierBuildsAsync(
            live.Collections.Select(collection => collection.Id),
            saved.Collections.Select(collection => collection.Id).Concat(putBack?.CollectionIds ?? []),
            id => IsCollectionHiddenByPersonAsync(id, since, ct));
        return live with
        {
            Products = live.Products.Where(product => !products.Contains(product.Id)).ToArray(),
            Collections = live.Collections
                .Where(collection => !collections.Contains(collection.Id))
                .Select(collection => collection with
                {
                    ProductIds = collection.ProductIds.Where(id => !products.Contains(id)).ToArray(),
                })
                .ToArray(),
        };
    }

    private static async Task<IReadOnlySet<string>> HiddenByEarlierBuildsAsync(
        IEnumerable<string> shown,
        IEnumerable<string> kept,
        Func<string, Task<bool>> isHiddenByPerson)
    {
        var hidden = new HashSet<string>(StringComparer.Ordinal);
        foreach (var id in shown.Except(kept, StringComparer.Ordinal))
        {
            if (!await isHiddenByPerson(id))
            {
                hidden.Add(id);
            }
        }

        return hidden;
    }

    private async Task<bool> IsProductHiddenByPersonAsync(
        string id,
        IReadOnlyList<PersonSave> since,
        CancellationToken ct)
    {
        return since.FirstOrDefault(save => save.Type is PersonSaveType.Product && save.ItemId == id) is { } last
            && await repository.FindRevisionAsync(id, last.Revision, ct) is { } revision
            && !ProductPublicationEligibility.IsPublic(CatalogueJson.Read<ProductDocument>(revision.Json));
    }

    private async Task<bool> IsCollectionHiddenByPersonAsync(
        string id,
        IReadOnlyList<PersonSave> since,
        CancellationToken ct)
    {
        return await repository.FindCollectionAsync(id, ct) is { } collection
            ? collection.IsHiddenByPerson is not false && IsSaved(PersonSaveType.Collection)
            : IsSaved(PersonSaveType.CollectionDeletion);

        bool IsSaved(PersonSaveType type) => since.Any(save => save.Type == type && save.ItemId == id);
    }
}
