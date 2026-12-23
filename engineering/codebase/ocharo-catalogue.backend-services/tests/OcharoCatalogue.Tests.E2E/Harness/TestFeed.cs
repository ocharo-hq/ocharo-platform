using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>The public feed.</summary>
public sealed class TestFeed(CatalogueClient client)
{
    /// <summary>Reads what the live product release shows.</summary>
    public async Task<PublicCatalogue> BuildAsync(string locale, CancellationToken ct) =>
        (await client.SendAsync(new PublicCatalogueGetQuery { Locale = locale }, ct)).Catalogue;

    /// <summary>Publishes the products as they are saved now, then reads the feed.</summary>
    public async Task<PublicCatalogue> PublishAsync(string locale, CancellationToken ct)
    {
        var releases = new TestProductReleases(client);
        if ((await releases.ChangesAsync()).HasChanges)
            await releases.PublishNowAsync();
        return await BuildAsync(locale, ct);
    }
}
