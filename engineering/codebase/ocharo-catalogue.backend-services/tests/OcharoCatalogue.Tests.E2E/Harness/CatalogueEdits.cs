using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>The edits a person makes in the web app: read, change, save at the revision read.</summary>
public sealed class CatalogueEdits(HttpClient client)
{
    private const string Settings = "/api/catalogue/settings";

    /// <summary>The person's own client, for calls that edit nothing.</summary>
    public HttpClient Client => client;

    /// <summary>Reads a product as an editable body with the revision it was read at.</summary>
    public async Task<JsonObject> ProductAsync(string id = ReleaseSeeder.ProductId)
    {
        var detail = await client.DataAsync($"/api/catalogue/products/{id}");
        var product = JsonNode.Parse(detail.GetProperty("document").GetRawText())!.AsObject();
        product["expectedRevision"] = detail.GetProperty("revision").GetInt32();
        return product;
    }

    /// <summary>Changes a product and saves it.</summary>
    public async Task<JsonElement> SaveProductAsync(Action<JsonObject> edit, string id = ReleaseSeeder.ProductId)
    {
        var product = await ProductAsync(id);
        edit(product);
        return await client.DataAsync(HttpMethod.Put, $"/api/catalogue/products/{id}", product);
    }

    /// <summary>Gives a product a new name in one language and approves it, which takes a second save.</summary>
    public async Task RenameAsync(string locale, string name, string id = ReleaseSeeder.ProductId)
    {
        await SaveProductAsync(product => product["locales"]![locale]!["name"] = name, id);
        await SaveProductAsync(product => product["locales"]![locale]!["status"] = "approved", id);
    }

    /// <summary>Gives a product one price for every quantity, in the two bands a price sheet has.</summary>
    public Task<JsonElement> PriceAsync(long price, string id = ReleaseSeeder.ProductId)
    {
        return SaveProductAsync(product => product["pricing"]!["tiers"] = Bands(price), id);
    }

    /// <summary>Makes the two bands of a price sheet, both at one price.</summary>
    public static JsonArray Bands(long price)
    {
        JsonObject Band(int from, int? to) => new() { ["minimumQuantity"] = from, ["maximumQuantity"] = to, ["unitPrice"] = price };
        return new JsonArray(Band(1, 9), Band(10, null));
    }

    /// <summary>Reads the settings as an editable body with the revision they were read at.</summary>
    public async Task<JsonObject> SettingsAsync()
    {
        var detail = await client.DataAsync(Settings);
        return new JsonObject
        {
            ["settings"] = JsonNode.Parse(detail.GetProperty("settings").GetRawText()),
            ["expectedRevision"] = detail.GetProperty("revision").GetInt32(),
        };
    }

    /// <summary>Changes the settings and saves them.</summary>
    public async Task<JsonElement> SaveSettingsAsync(Action<JsonNode> edit)
    {
        var body = await SettingsAsync();
        edit(body["settings"]!);
        return await client.DataAsync(HttpMethod.Put, Settings, body);
    }

    /// <summary>Saves a collection, a new one without a revision.</summary>
    public Task<JsonElement> SaveCollectionAsync(
        string id,
        string name,
        string[] productIds,
        bool isPublished = true,
        int? expectedRevision = null)
    {
        var body = new { expectedRevision, id, names = new { uz = name }, productIds, isPublished };
        return expectedRevision is null
            ? client.DataAsync(HttpMethod.Post, "/api/catalogue/collections", body)
            : client.DataAsync(HttpMethod.Put, $"/api/catalogue/collections/{id}", body);
    }
}
