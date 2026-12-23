using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>People, an earlier build and restarts in any order: the feed holds only what was approved.</summary>
/// <remarks>Every saved value is used once, so a value in the feed tells who saved it.</remarks>
public sealed class ReleaseSequenceTests
{
    private const int Steps = 60;
    private const string Releases = "/api/catalogue/releases";

    private static readonly string[] Locales = ["uz", "ru", "en"];
    private static readonly string[] CollectionIds = ["spring", "summer"];

    // The note of settings nobody saved yet is public with the first release.
    private readonly HashSet<string> allowed = new([$"settings note {CatalogueSettings.Default().PriceNote}"], StringComparer.Ordinal);
    private readonly HashSet<string> savedByPeople = new(StringComparer.Ordinal);
    private readonly HashSet<string> namedProducts = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> isNamedSwitch = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> held = new(StringComparer.Ordinal);
    private readonly List<string> log = [];
    private Random random = null!;
    private RestartedStore store = null!;
    private CatalogueHost host = null!;
    private HttpClient owner = null!;
    private int values;
    private bool isEarlierSaveWaiting = true;

    public static TheoryData<int> Seeds()
    {
        return new TheoryData<int>(Enumerable.Range(1, 8));
    }

    [Theory]
    [MemberData(nameof(Seeds))]
    public async Task Feed_ShouldHoldNothingAPersonSavedAndNoOwnerApproved_InAnyOrderOfSteps(int seed)
    {
        random = new Random(seed);
        store = seed % 4 == 0 ? await RestartedStore.CreateAsync() : await RestartedStore.CreateFromEarlierBuildAsync();
        Observe(new Dictionary<string, JsonNode>(), await ReadStoreAsync(), isPerson: false);
        await StartAsync();
        try
        {
            await CheckAsync();
            for (var step = 0; step < Steps; step++)
            {
                await StepAsync();
                await CheckAsync();
            }
        }
        catch (Exception exception)
        {
            throw new InvalidOperationException($"Seed {seed}, after:\n{string.Join('\n', log)}", exception);
        }
        finally
        {
            await StopAsync();
            store.Dispose();
        }
    }

    private async Task StepAsync()
    {
        var before = await ReadStoreAsync();
        switch (random.Next(10))
        {
            case 0 or 1 or 2:
                await PersonSavesAsync(before);
                Observe(before, await ReadStoreAsync(), isPerson: true);
                break;
            case 3 or 4 or 5:
                await EarlierBuildSavesAsync(before);
                Observe(before, await ReadStoreAsync(), isPerson: false);
                break;
            case 6:
                await OwnerDecidesAsync();
                break;
            default:
                await BootAsync();
                break;
        }
    }

    private async Task PersonSavesAsync(IReadOnlyDictionary<string, JsonNode> saved)
    {
        using var editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        var edits = new CatalogueEdits(editor);
        var products = Products(saved);
        if (products.Length == 0)
        {
            log.Add("the host stores the first product");
            await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
            return;
        }

        var id = Pick(products);
        var collection = Pick(CollectionIds);
        switch (random.Next(7))
        {
            case 0 when products.Length < 5:
                log.Add($"a person copies {id}");
                await editor.DataAsync(HttpMethod.Post, $"/api/catalogue/products/{id}/duplicate");
                break;
            case 1:
                var note = Next();
                log.Add($"a person saves the note {note}");
                await edits.SaveSettingsAsync(settings => settings["priceNote"] = note);
                break;
            case 2 when saved.TryGetValue($"collection {collection}", out var current):
                var revision = current["revision"]!.GetValue<int>();
                if (random.Next(3) == 0)
                {
                    log.Add($"a person deletes {collection}");
                    await editor.DataAsync(HttpMethod.Delete, $"/api/catalogue/collections/{collection}?expectedRevision={revision}");
                }
                else
                {
                    log.Add($"a person saves {collection}");
                    await edits.SaveCollectionAsync(collection, Next(), Some(products), random.Next(4) > 0, revision);
                }

                break;
            case 2:
                log.Add($"a person creates {collection}");
                await edits.SaveCollectionAsync(collection, Next(), Some(products), random.Next(4) > 0);
                break;
            case 3:
                var older = random.Next(1, saved[$"product {id}"]["revision"]!.GetValue<int>() + 1);
                log.Add($"a person restores {id} to {older}");
                var expectedRevision = saved[$"product {id}"]["revision"]!.GetValue<int>();
                await editor.DataAsync(HttpMethod.Post, $"/api/catalogue/products/{id}/revisions/{older}/restore", new { expectedRevision });
                break;
            default:
                var edit = ProductEdit(isBands: true);
                log.Add($"a person saves {id}: {edit.Name}");
                await edits.SaveProductAsync(product => edit.Apply(product), id);
                break;
        }
    }

    private async Task EarlierBuildSavesAsync(IReadOnlyDictionary<string, JsonNode> saved)
    {
        var products = Products(saved);
        if (products.Length == 0)
        {
            log.Add("nothing for the earlier build to save");
            return;
        }

        isEarlierSaveWaiting = true;
        var id = Pick(products);
        var collection = Pick(CollectionIds);
        switch (random.Next(8))
        {
            case 0 when products.Length < 5:
                log.Add($"the earlier build copies {id}");
                await store.Earlier.CopyProductAsync($"earlier-{++values}", null, id);
                break;
            case 1 when saved.ContainsKey("settings"):
                var note = Next();
                log.Add($"the earlier build saves the note {note}");
                await store.Earlier.SavePriceNoteAsync(note);
                break;
            case 2 when saved.ContainsKey($"collection {collection}"):
                if (random.Next(3) == 0)
                {
                    log.Add($"the earlier build deletes {collection}");
                    await store.Earlier.DeleteCollectionAsync(collection);
                }
                else
                {
                    var name = Next();
                    var listed = random.Next(2) == 0 ? null : Some(products);
                    var isPublished = random.Next(4) > 0;
                    log.Add($"the earlier build saves {collection}");
                    await store.Earlier.SaveCollectionAsync(collection, document =>
                    {
                        document["names"]!["uz"] = name;
                        document["isPublished"] = isPublished;
                        document["productIds"] = listed is null ? document["productIds"]!.DeepClone() : JsonSerializer.SerializeToNode(listed);
                    });
                }

                break;
            case 2:
                log.Add($"the earlier build creates {collection}");
                await store.Earlier.CreateCollectionAsync(collection, Next(), Some(products));
                break;
            case 3:
                var older = random.Next(1, saved[$"product {id}"]["revision"]!.GetValue<int>() + 1);
                log.Add($"the earlier build restores {id} to {older}");
                await store.Earlier.RestoreAsync(older, id);
                break;
            case 4:
                log.Add($"the earlier build saves a private note on {id}");
                await store.Earlier.SaveNoteAsync(Next(), id);
                break;
            default:
                var edit = ProductEdit(isBands: false);
                log.Add($"the earlier build saves {id}: {edit.Name}");
                await store.Earlier.SaveProductAsync(product => edit.Apply(product), id);
                break;
        }
    }

    private (string Name, Action<JsonNode> Apply) ProductEdit(bool isBands)
    {
        var locale = Pick(Locales);
        var status = Pick(["draft", "active", "active", "active", "archived"]);
        var price = 1_000 + ++values;
        var name = Next();
        var priceStatus = Pick(["draft", "confirmed", "confirmed"]);
        return random.Next(5) switch
        {
            0 => (status, product => product["status"] = status),
            1 => ($"approves {locale}", product => product["locales"]![locale]!["status"] = "approved"),
            2 => ($"drafts {name} in {locale}", product =>
            {
                product["locales"]![locale]!["name"] = name;
                product["locales"]![locale]!["status"] = "draft";
            }),
            3 => ($"price {priceStatus}", product => SavePrice(product, product["pricing"]!["tiers"]![0]!["unitPrice"]!.GetValue<long>())),
            _ => ($"price {price} {priceStatus}", product => SavePrice(product, price)),
        };

        void SavePrice(JsonNode product, long value)
        {
            product["pricing"]!["status"] = priceStatus;
            if (isBands)
            {
                product["pricing"]!["tiers"] = CatalogueEdits.Bands(value);
            }
            else
            {
                product["pricing"]!["tiers"]![0]!["unitPrice"] = value;
            }
        }
    }

    private async Task OwnerDecidesAsync()
    {
        var releases = (await owner.ReleasesAsync()).EnumerateArray().ToArray();
        var older = releases
            .Where(release => !release.GetProperty("isLive").GetBoolean() && release.Text("withdrawnAtUtc") is null)
            .Select(release => release.Text("id")!)
            .ToArray();
        switch (random.Next(5))
        {
            case 0 when releases.Length > 0 && releases[0].GetProperty("isLive").GetBoolean():
                log.Add("the owner withdraws the live release");
                await owner.DataAsync(HttpMethod.Post, $"{Releases}/{releases[0].Text("id")}/withdraw", new { reason = "Wrong" });
                held.Clear();
                break;
            case 1 or 2 when older.Length > 0:
                var back = Pick(older);
                if (await DecideAsync($"{Releases}/{back}/changes", $"{Releases}/{back}/activate"))
                {
                    log.Add($"the owner puts {back} back");
                    await HoldAsync();
                }

                break;
            default:
                if (await DecideAsync($"{Releases}/changes", Releases))
                {
                    log.Add("the owner publishes");
                    held.Clear();
                    allowed.UnionWith(await FactsAsync());
                }

                break;
        }
    }

    private async Task<bool> DecideAsync(string review, string write)
    {
        var changes = await owner.DataAsync(review);
        if (!changes.GetProperty("hasChanges").GetBoolean())
        {
            return false;
        }

        var body = new { fingerprint = changes.Text("fingerprint"), note = "Reviewed", allowRemovals = true };
        await owner.DataAsync(HttpMethod.Post, write, body);
        isEarlierSaveWaiting = false;
        return true;
    }

    // What the saved state would change now is what the owner put back instead of it.
    private async Task HoldAsync()
    {
        held.Clear();
        var changes = await owner.DataAsync($"{Releases}/changes");
        var facts = await FactsAsync();
        foreach (var kind in new[] { "product", "collection" })
        {
            foreach (var list in changes.GetProperty($"{kind}s").EnumerateObject())
            {
                // A collection that only lists other products may be the one saved: its products changed, not it.
                foreach (var change in list.Value.EnumerateArray().Where(change => Fields(change) != "productIds"))
                {
                    held[$"{kind} {change.Text("id")}"] = Of(facts, $"{kind} {change.Text("id")}");
                }
            }
        }

        if (changes.GetProperty("feed").EnumerateArray().Any(field => field.GetString() == "priceNote"))
        {
            held["settings"] = Of(facts, "settings");
        }

        static string Fields(JsonElement change) => string.Join(' ', change.GetProperty("fields").EnumerateArray());
    }

    private async Task BootAsync()
    {
        var before = (await owner.ReleasesAsync()).GetArrayLength();
        if (random.Next(2) == 0)
        {
            log.Add("a restart");
            await StopAsync();
            await StartAsync();
        }
        else
        {
            log.Add("three more hosts boot at once");
            await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => Task.Run(EnsureAsync)));
        }

        var made = (await owner.ReleasesAsync()).GetArrayLength() - before;
        await EnsureAsync();
        var again = (await owner.ReleasesAsync()).GetArrayLength() - before;

        made.Should().BeInRange(0, isEarlierSaveWaiting ? 1 : 0, "a host makes one release, and only for an earlier build's save");
        again.Should().Be(made, "the next boot finds nothing more");
        await CheckUntouchedProductsAsync();
        isEarlierSaveWaiting = false;
    }

    private async Task EnsureAsync()
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<SystemProductReleaseService>().EnsureAsync(CancellationToken.None);
    }

    private async Task CheckAsync()
    {
        var facts = await FactsAsync();
        facts.Except(allowed).Should().BeEmpty("a person saved it and no owner approved it");
        foreach (var (item, shown) in held)
        {
            Of(facts, item).Should().Be(shown, "the owner put {0} back", item);
        }

        var newest = (await owner.ReleasesAsync()).EnumerateArray().FirstOrDefault();
        if (newest.ValueKind is JsonValueKind.Object && !newest.GetProperty("isLive").GetBoolean())
        {
            facts.Should().NotContain(fact => fact.StartsWith("product"), "the owner withdrew it");
        }
    }

    // A product no person ever saved is on the site as the earlier build left it.
    private async Task CheckUntouchedProductsAsync()
    {
        var newest = (await owner.ReleasesAsync()).EnumerateArray().FirstOrDefault();
        if (newest.ValueKind is JsonValueKind.Object && !newest.GetProperty("isLive").GetBoolean())
        {
            return;
        }

        var facts = await FactsAsync();
        foreach (var (item, product) in await ReadStoreAsync())
        {
            if (item.StartsWith("product") && !namedProducts.Contains(item) && !held.ContainsKey(item))
            {
                var languages = product["status"]!.GetValue<string>() == "active"
                    ? Locales.Where(locale => product["locales"]![locale]!["status"]!.GetValue<string>() == "approved")
                    : [];
                facts.Where(fact => fact.StartsWith($"{item} is public")).Should()
                    .BeEquivalentTo(languages.Select(locale => $"{item} is public in {locale}"), "nobody but the earlier build saved it");
            }
        }
    }

    private async Task StartAsync()
    {
        host = store.Boot();
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        (await owner.GetAsync("/health")).EnsureSuccessStatusCode();
    }

    private async Task StopAsync()
    {
        owner.Dispose();
        await host.DisposeAsync();
    }

    private static string Of(IEnumerable<string> facts, string item)
    {
        // Which products a collection lists also moves with the products themselves.
        return string.Join('\n', facts.Where(fact => fact.StartsWith($"{item} ") && !fact.Contains(" lists ")).Order());
    }

    private async Task<HashSet<string>> FactsAsync()
    {
        var facts = new HashSet<string>(StringComparer.Ordinal);
        foreach (var locale in Locales)
        {
            using var response = await owner.GetAsync($"/api/public/catalogue?locale={locale}");
            if (response.StatusCode == HttpStatusCode.ServiceUnavailable)
            {
                return facts;
            }

            var feed = JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());
            facts.Add($"settings note {feed.Text("priceNote")}");
            foreach (var product in feed.GetProperty("products").EnumerateArray())
            {
                var item = $"product {product.Text("id")}";
                facts.Add($"{item} is public in {locale}");
                facts.Add($"{item} name {locale} {product.Text("name")}");
                if (RestartedStore.Price(product) is { } price)
                {
                    facts.Add($"{item} price {price}");
                }
            }

            foreach (var collection in feed.GetProperty("collections").EnumerateArray())
            {
                var item = $"collection {collection.Text("id")}";
                facts.Add($"{item} is public");
                facts.Add($"{item} name {collection.GetProperty("names").Text("uz")}");
                facts.UnionWith(collection.GetProperty("productIds").EnumerateArray().Select(product => $"{item} lists {product}"));
            }
        }

        return facts;
    }

    // The earlier build's own values may be public, all of an item it made, and what it let out itself.
    private void Observe(
        IReadOnlyDictionary<string, JsonNode> before,
        IReadOnlyDictionary<string, JsonNode> after,
        bool isPerson)
    {
        foreach (var (item, document) in after)
        {
            var old = before.TryGetValue(item, out var known) ? Parts(item, known) : [];
            var now = Parts(item, document);
            if (isPerson && item.StartsWith("product") && document["revision"]!.GetValue<int>() != (known?["revision"]?.GetValue<int>() ?? 0))
            {
                namedProducts.Add(item);
            }

            foreach (var (part, value) in now.Where(part => old.GetValueOrDefault(part.Key) != part.Value))
            {
                if (part is "status" or "published" || part.StartsWith("approved") || part.StartsWith("lists"))
                {
                    isNamedSwitch[$"{item} {part}"] = isPerson;
                }
                else if (isPerson)
                {
                    savedByPeople.Add(value);
                }
                else if (known is null || !savedByPeople.Contains(value))
                {
                    allowed.Add($"{item} {part} {value}");
                }
            }

            allowed.UnionWith(Public(item, now));
        }
    }

    private IEnumerable<string> Public(string item, IReadOnlyDictionary<string, string> parts)
    {
        bool IsOpen(string part, string value) => parts.GetValueOrDefault(part) == value && !isNamedSwitch.GetValueOrDefault($"{item} {part}");
        if (item.StartsWith("product"))
        {
            return Locales
                .Where(locale => IsOpen("status", "active") && IsOpen($"approved {locale}", "approved"))
                .Select(locale => $"{item} is public in {locale}");
        }

        return parts.Keys
            .Where(part => part.StartsWith("lists") && IsOpen(part, "yes"))
            .Select(part => $"{item} {part}")
            .Concat(IsOpen("published", "true") ? [$"{item} is public"] : []);
    }

    private static Dictionary<string, string> Parts(string item, JsonNode document)
    {
        var parts = new Dictionary<string, string>(StringComparer.Ordinal);
        if (item == "settings")
        {
            parts["note"] = document["priceNote"]!.GetValue<string>();
        }
        else if (item.StartsWith("collection"))
        {
            parts["published"] = document["isPublished"]!.GetValue<bool>() ? "true" : "false";
            parts["name"] = document["names"]!["uz"]!.GetValue<string>();
            foreach (var product in document["productIds"]!.AsArray())
            {
                parts[$"lists {product}"] = "yes";
            }
        }
        else
        {
            parts["status"] = document["status"]!.GetValue<string>();
            parts["price"] = document["pricing"]!["tiers"]![0]!["unitPrice"]!.GetValue<long>().ToString(CultureInfo.InvariantCulture);
            foreach (var locale in Locales)
            {
                parts[$"approved {locale}"] = document["locales"]![locale]!["status"]!.GetValue<string>();
                parts[$"name {locale}"] = document["locales"]![locale]!["name"]!.GetValue<string>();
            }
        }

        return parts;
    }

    private async Task<Dictionary<string, JsonNode>> ReadStoreAsync()
    {
        await using var connection = new NpgsqlConnection(store.Database);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT 'product ' || id, revision, document FROM catalogue.products
            UNION ALL SELECT 'collection ' || id, revision, document FROM catalogue.collections
            UNION ALL SELECT 'settings', revision, document FROM catalogue.settings
            """,
            connection);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new Dictionary<string, JsonNode>(StringComparer.Ordinal);
        while (await reader.ReadAsync())
        {
            var document = JsonNode.Parse(reader.GetString(2))!;
            document["revision"] = reader.GetInt32(1);
            rows[reader.GetString(0)] = document;
        }

        return rows;
    }

    private static string[] Products(IReadOnlyDictionary<string, JsonNode> saved)
    {
        return saved.Keys.Where(item => item.StartsWith("product ")).Select(item => item["product ".Length..]).Order().ToArray();
    }

    private string[] Some(string[] products)
    {
        return products.Where(_ => random.Next(2) == 0).ToArray();
    }

    private T Pick<T>(IReadOnlyList<T> items)
    {
        return items[random.Next(items.Count)];
    }

    private string Next()
    {
        return $"value-{++values}";
    }
}
