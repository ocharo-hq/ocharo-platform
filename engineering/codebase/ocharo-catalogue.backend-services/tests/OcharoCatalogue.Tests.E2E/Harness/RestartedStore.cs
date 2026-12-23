using System.Net;
using System.Text.Json;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>One store and the hosts that boot on it one after another, as restarts and deploys do.</summary>
public sealed class RestartedStore : IDisposable
{
    private readonly string files = Path.Combine(Path.GetTempPath(), "ocharo-catalogue-store", $"{Guid.NewGuid():N}");
    private readonly Dictionary<string, string?> settings;

    private RestartedStore(string database)
    {
        settings = new Dictionary<string, string?>
        {
            [CatalogueTestDatabase.ConnectionKey] = database,
            ["Catalogue:DataRoot"] = files,
        };
        Earlier = new EarlierBuild(database);
    }

    /// <summary>What an earlier build writes into the store, whichever hosts run beside it.</summary>
    public EarlierBuild Earlier { get; }

    /// <summary>The store's own connection string.</summary>
    public string Database => settings[CatalogueTestDatabase.ConnectionKey]!;

    /// <summary>Creates an empty, migrated store.</summary>
    public static async Task<RestartedStore> CreateAsync()
    {
        return new RestartedStore(await CatalogueTestDatabase.CreateAsync());
    }

    /// <summary>Creates a store as an upgrade finds it: one public product, collection and settings, unnamed.</summary>
    public static async Task<RestartedStore> CreateFromEarlierBuildAsync()
    {
        var store = await CreateAsync();
        await store.OnHostAsync(
            async edits =>
            {
                await edits.SaveSettingsAsync(settings => settings["priceNote"] = "Ask us");
                await edits.SaveCollectionAsync("spring", "Bahor", [ReleaseSeeder.ProductId]);
            },
            seed: true);
        await store.Earlier.ForgetWhoSavedAsync();
        return store;
    }

    /// <summary>Boots a host, lets a person work on it and stops it.</summary>
    /// <param name="work">What the person does.</param>
    /// <param name="person">Who does it.</param>
    /// <param name="seed">Whether the host itself stores the usual product first.</param>
    public async Task OnHostAsync(
        Func<CatalogueEdits, Task> work,
        string person = CatalogueSignIn.Owner,
        bool seed = false)
    {
        await using var host = Boot();
        if (seed)
        {
            await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        }

        using var client = CatalogueSignIn.CreateClient(host.Factory, person);
        await work(new CatalogueEdits(client));
    }

    /// <summary>Boots a host and reads what it serves: the feed as text or <c>503</c>, and every release.</summary>
    public async Task<(string Feed, JsonElement Releases)> RestartAsync()
    {
        await using var host = Boot();
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        return (await FeedAsync(client), await client.ReleasesAsync());
    }

    /// <summary>Boots a host on the store; the caller stops it.</summary>
    public CatalogueHost Boot()
    {
        return CatalogueHost.Create(settings);
    }

    /// <summary>Deletes the images its hosts stored.</summary>
    public void Dispose()
    {
        if (Directory.Exists(files))
        {
            Directory.Delete(files, true);
        }
    }

    /// <summary>Reads the English feed as text: products with prices, collections with products, the note.</summary>
    public static async Task<string> FeedAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/api/public/catalogue?locale=en");
        if (response.StatusCode == HttpStatusCode.ServiceUnavailable)
        {
            return "503";
        }

        var feed = JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());
        var products = feed.GetProperty("products").EnumerateArray()
            .Select(product => $"{product.Text("id")} {product.Text("name")} {Price(product) ?? "no price"}");
        var collections = feed.GetProperty("collections").EnumerateArray()
            .Select(collection => $"{collection.Text("id")} {collection.GetProperty("names").Text("uz")} "
                + $"[{string.Join(' ', collection.GetProperty("productIds").EnumerateArray())}]");
        return string.Join(", ", [.. products, .. collections, feed.Text("priceNote")]);
    }

    /// <summary>Gets the price of one piece in a feed's product; null when the feed shows none.</summary>
    public static string? Price(JsonElement product)
    {
        return product.GetProperty("pricing") is { ValueKind: JsonValueKind.Object } pricing ? pricing.Text("retail") : null;
    }
}
