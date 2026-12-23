using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>People, an earlier build, an owner and restarts in any order: the feed is what the rule says.</summary>
/// <remarks>The test plays the rule itself, on the stored documents it reads after each step.</remarks>
public sealed class ReleaseSequenceTests
{
    private const int Steps = 60;
    private const string Releases = "/api/catalogue/releases";
    private const string Settings = "settings";

    private static readonly string[] Locales = ["uz", "ru", "en"];
    private static readonly string[] FeedLocales = [.. Locales, "fr"];
    private static readonly string[] CollectionIds = ["spring", "summer"];

    // What each release shows, by its id, and what the live one does; null before the first.
    private readonly Dictionary<string, Dictionary<string, JsonNode>> released = new(StringComparer.Ordinal);
    private Dictionary<string, JsonNode>? live;
    private bool isWithdrawn;

    // The rows a person saved since the live release and whether that hid the item, and the rows a person deleted.
    private readonly Dictionary<string, bool> savedByPeople = new(StringComparer.Ordinal);
    private readonly HashSet<string> deletedByPeople = new(StringComparer.Ordinal);

    // What the owner put back though it is hidden as saved; null when the live release was not put back.
    private HashSet<string>? putBack;
    private readonly List<string> log = [];
    private Random random = null!;
    private RestartedStore store = null!;
    private CatalogueHost host = null!;
    private HttpClient owner = null!;
    private int values;

    public static TheoryData<int> Seeds()
    {
        return new TheoryData<int>(Enumerable.Range(1, 8));
    }

    [Theory]
    [MemberData(nameof(Seeds))]
    public async Task Feed_ShouldFollowTheRule_InAnyOrderOfSteps(int seed)
    {
        random = new Random(seed);
        store = seed % 4 == 0 ? await RestartedStore.CreateAsync() : await RestartedStore.CreateFromEarlierBuildAsync();
        await StartAsync();
        try
        {
            await ExpectBootAsync(releasesBefore: 0);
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
                ObservePerson(before, await ReadStoreAsync());
                break;
            case 3 or 4 or 5:
                await EarlierBuildSavesAsync(before);

                // Nothing of a person's save is left in a row that is gone.
                before.Keys.Except((await ReadStoreAsync()).Keys).ToList().ForEach(item => savedByPeople.Remove(item));
                break;
            case 6:
                await OwnerDecidesAsync(before);
                break;
            default:
                await BootAsync();
                break;
        }
    }

    private void ObservePerson(IReadOnlyDictionary<string, JsonNode> before, IReadOnlyDictionary<string, JsonNode> after)
    {
        foreach (var (item, document) in after)
        {
            if (!before.TryGetValue(item, out var old) || Revision(old) != Revision(document))
            {
                savedByPeople[item] = !IsPublic(item, document);
            }
        }

        foreach (var item in before.Keys.Except(after.Keys))
        {
            savedByPeople.Remove(item);
            deletedByPeople.Add(item);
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

    private async Task OwnerDecidesAsync(IReadOnlyDictionary<string, JsonNode> saved)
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
                isWithdrawn = true;
                break;
            case 1 or 2 when older.Length > 0:
                var back = Pick(older);
                if (await DecideAsync($"{Releases}/{back}/changes", $"{Releases}/{back}/activate"))
                {
                    log.Add($"the owner puts {back} back");
                    await SetLiveAsync(released[back]);
                    putBack = live!.Keys.Except(Public(saved).Keys).ToHashSet(StringComparer.Ordinal);
                }

                break;
            default:
                if (await DecideAsync($"{Releases}/changes", Releases))
                {
                    log.Add("the owner publishes");
                    await SetLiveAsync(Public(saved));
                    putBack = null;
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
        savedByPeople.Clear();
        deletedByPeople.Clear();
        isWithdrawn = false;
        return true;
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

        await ExpectBootAsync(before);
        var made = (await owner.ReleasesAsync()).GetArrayLength();
        await EnsureAsync();
        (await owner.ReleasesAsync()).GetArrayLength().Should().Be(made, "the next boot finds nothing more");
    }

    // The rule: all of the saved state while no save names a person, else the live release without what was hidden.
    private async Task ExpectBootAsync(int releasesBefore)
    {
        var saved = await ReadStoreAsync();
        var isWhole = putBack is null && savedByPeople.Count + deletedByPeople.Count == 0;
        var next = isWhole
            ? Public(saved)
            : live?.Where(item => IsKept(item.Key, saved)).ToDictionary(StringComparer.Ordinal);
        var isMade = !isWithdrawn && next is not null && (live is null
            ? next.Keys.Any(item => item.StartsWith("product"))
            : !Facts(next).SetEquals(Facts(live)));
        (await owner.ReleasesAsync()).GetArrayLength().Should().Be(releasesBefore + (isMade ? 1 : 0), "the hosts make one release or none");
        if (isMade)
        {
            await SetLiveAsync(next!);
        }

        if (live is not null && !isWithdrawn && !Facts(Public(saved)).SetEquals(Facts(live)))
        {
            (await owner.DataAsync($"{Releases}/changes")).GetProperty("hasChanges").GetBoolean().Should().BeTrue("the rest waits");
        }
    }

    private bool IsKept(string item, IReadOnlyDictionary<string, JsonNode> saved)
    {
        return item == Settings
            || putBack?.Contains(item) == true
            || (saved.TryGetValue(item, out var document)
                ? IsPublic(item, document) || savedByPeople.GetValueOrDefault(item)
                : deletedByPeople.Contains(item));
    }

    private async Task SetLiveAsync(Dictionary<string, JsonNode> items)
    {
        live = items;
        released[(await owner.ReleasesAsync())[0].Text("id")!] = items;
    }

    private async Task EnsureAsync()
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<SystemProductReleaseService>().EnsureAsync(CancellationToken.None);
    }

    private async Task CheckAsync()
    {
        (await FeedAsync()).Should().BeEquivalentTo(live is null ? [] : Facts(isWithdrawn ? OnlySettings(live) : live));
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

    private async Task<HashSet<string>> FeedAsync()
    {
        var facts = new HashSet<string>(StringComparer.Ordinal);
        foreach (var locale in FeedLocales)
        {
            using var response = await owner.GetAsync($"/api/public/catalogue?locale={locale}");
            if (response.StatusCode == HttpStatusCode.ServiceUnavailable)
            {
                return facts;
            }

            var feed = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
            facts.Add($"note {feed["priceNote"]}");
            facts.UnionWith(feed["products"]!.AsArray().Select(product =>
                $"{locale} {product!["id"]} {product["name"]} {product["pricing"]?["tiers"]?.ToJsonString()}"));
            facts.UnionWith(feed["collections"]!.AsArray().Select(collection =>
                $"{locale} {collection!["id"]} {collection["names"]!["uz"]} {string.Join(' ', collection["productIds"]!.AsArray())}"));
        }

        return facts;
    }

    // What the feed reads when a release shows these documents.
    private static HashSet<string> Facts(IReadOnlyDictionary<string, JsonNode> items)
    {
        var note = items.TryGetValue(Settings, out var settings) ? $"{settings["priceNote"]}" : CatalogueSettings.Default().PriceNote;
        var facts = new HashSet<string>([$"note {note}"], StringComparer.Ordinal);
        foreach (var locale in FeedLocales)
        {
            var shown = items
                .Where(item => item.Key.StartsWith("product") && IsApproved(item.Value, locale))
                .ToDictionary(item => $"{item.Value["id"]}", item => item.Value);
            facts.UnionWith(shown.Select(product => $"{locale} {product.Key} {Copy(product.Value, locale)["name"]} {Price(product.Value)}"));
            facts.UnionWith(items
                .Where(item => item.Key.StartsWith("collection"))
                .Select(item => $"{locale} {item.Value["id"]} {item.Value["names"]!["uz"]} "
                    + string.Join(' ', item.Value["productIds"]!.AsArray().Where(id => shown.ContainsKey($"{id}")))));
        }

        return facts;

        static string? Price(JsonNode product) =>
            $"{product["pricing"]!["status"]}" == "confirmed" ? product["pricing"]!["tiers"]!.ToJsonString() : null;
    }

    private static Dictionary<string, JsonNode> Public(IReadOnlyDictionary<string, JsonNode> saved)
    {
        return saved.Where(item => item.Key == Settings || IsPublic(item.Key, item.Value)).ToDictionary(StringComparer.Ordinal);
    }

    private static Dictionary<string, JsonNode> OnlySettings(IReadOnlyDictionary<string, JsonNode> items)
    {
        return items.Where(item => item.Key == Settings).ToDictionary(StringComparer.Ordinal);
    }

    private static bool IsPublic(string item, JsonNode document)
    {
        return item.StartsWith("product")
            ? $"{document["status"]}" == "active" && FeedLocales.Any(locale => IsApproved(document, locale))
            : item.StartsWith("collection") && document["isPublished"]!.GetValue<bool>();
    }

    private static bool IsApproved(JsonNode product, string locale)
    {
        return $"{Copy(product, locale)["status"]}" == "approved";
    }

    private static JsonNode Copy(JsonNode product, string locale)
    {
        return (product["locales"]![locale] ?? product["locales"]!["additional"]![locale])!;
    }

    private static int Revision(JsonNode document)
    {
        return document["revision"]!.GetValue<int>();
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
