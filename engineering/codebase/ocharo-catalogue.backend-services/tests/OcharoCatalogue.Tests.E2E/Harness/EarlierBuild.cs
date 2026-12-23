using System.Text.Json;
using System.Text.Json.Nodes;
using Npgsql;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Writes as the build before product releases does: its own columns, so no person and no release.</summary>
public sealed class EarlierBuild(string connectionString)
{
    /// <summary>Makes every stored save look as this build never saw it: the store an upgrade finds.</summary>
    public async Task ForgetWhoSavedAsync()
    {
        await RunAsync("UPDATE catalogue.product_revisions SET saved_by_subject = NULL, saved_by_name = NULL");
        foreach (var table in new[] { "collections", "settings" })
        {
            await RunAsync($"UPDATE catalogue.{table} SET saved_by_subject = NULL, saved_by_name = NULL, saved_by_revision = NULL");
        }
    }

    /// <summary>Saves the seeded product at a new price for one piece.</summary>
    public Task SavePriceAsync(long price, string id = ReleaseSeeder.ProductId)
    {
        return SaveProductAsync(product => product["pricing"]!["tiers"]![0]!["unitPrice"] = price, id);
    }

    /// <summary>Saves the seeded product with a private note, which no visitor may notice.</summary>
    public Task SaveNoteAsync(string note, string id = ReleaseSeeder.ProductId)
    {
        return SaveProductAsync(product => product["notes"] = note, id);
    }

    /// <summary>Saves the seeded product with another status; only an active one is on the site.</summary>
    public Task SaveStatusAsync(string status, string id = ReleaseSeeder.ProductId)
    {
        return SaveProductAsync(product => product["status"] = status, id);
    }

    /// <summary>Saves a product again as one of its older revisions was.</summary>
    public async Task RestoreAsync(int revision, string id = ReleaseSeeder.ProductId)
    {
        var older = await ReadAsync(
            $"SELECT document FROM catalogue.product_revisions WHERE product_id = @id AND revision = {revision}",
            ("id", id));
        await SaveProductAsync(product => product.ReplaceWith(older!.DeepClone()), id);
    }

    /// <summary>Changes a product's document and saves it as the next revision.</summary>
    public async Task SaveProductAsync(Action<JsonNode> edit, string id = ReleaseSeeder.ProductId)
    {
        // Under a parent, so an edit may replace the document whole.
        var parent = new JsonObject { ["document"] = await ReadAsync("SELECT document FROM catalogue.products WHERE id = @id", ("id", id)) };
        edit(parent["document"]!);
        var product = parent["document"]!;
        await RunAsync(
            """
            UPDATE catalogue.products SET revision = revision + 1, updated_at = @now, status = @status, document = @document
            WHERE id = @id
            """,
            ("status", product["status"]!.GetValue<string>()),
            ("document", ToText(product)),
            ("id", id));
        await SnapshotAsync(id);
    }

    /// <summary>Creates a product as a copy of another one.</summary>
    public async Task CopyProductAsync(string copy, Action<JsonNode>? edit = null, string id = ReleaseSeeder.ProductId)
    {
        var product = (await ReadAsync("SELECT document FROM catalogue.products WHERE id = @id", ("id", id)))!;
        product["id"] = copy;
        edit?.Invoke(product);
        await RunAsync(
            """
            INSERT INTO catalogue.products (id, garment_type, status, sort_order, revision, created_at, updated_at, document)
            VALUES (@id, @type, @status, @order, 1, @now, @now, @document)
            """,
            ("id", copy),
            ("type", product["garmentType"]!.GetValue<string>()),
            ("status", product["status"]!.GetValue<string>()),
            ("order", product["sortOrder"]!.GetValue<int>()),
            ("document", ToText(product)));
        await SnapshotAsync(copy);
    }

    /// <summary>Saves the settings with another price note.</summary>
    public Task SavePriceNoteAsync(string note)
    {
        return SaveSettingsAsync(settings => settings["priceNote"] = note);
    }

    /// <summary>Changes the settings and saves them.</summary>
    public async Task SaveSettingsAsync(Action<JsonNode> edit)
    {
        var settings = (await ReadAsync("SELECT document FROM catalogue.settings"))!;
        edit(settings);
        await RunAsync(
            "UPDATE catalogue.settings SET revision = revision + 1, document = @document",
            ("document", ToText(settings)));
    }

    /// <summary>Saves a collection under another Uzbek name.</summary>
    public Task RenameCollectionAsync(string id, string name)
    {
        return SaveCollectionAsync(id, collection => collection["names"]!["uz"] = name);
    }

    /// <summary>Changes a collection and saves it.</summary>
    public async Task SaveCollectionAsync(string id, Action<JsonNode> edit)
    {
        var collection = (await ReadAsync("SELECT document FROM catalogue.collections WHERE id = @id", ("id", id)))!;
        edit(collection);
        await RunAsync(
            """
            UPDATE catalogue.collections SET revision = revision + 1, updated_at = @now, sort_order = @order, document = @document
            WHERE id = @id
            """,
            ("order", collection["sortOrder"]!.GetValue<int>()),
            ("document", ToText(collection)),
            ("id", id));
    }

    /// <summary>Creates a published collection.</summary>
    public Task CreateCollectionAsync(string id, string name, params string[] productIds)
    {
        var collection = new
        {
            id,
            names = new { uz = name },
            description = (string?)null,
            productIds,
            isPublished = true,
            sortOrder = 0,
        };
        return RunAsync(
            "INSERT INTO catalogue.collections (id, sort_order, revision, updated_at, document) VALUES (@id, 0, 1, @now, @document)",
            ("id", id),
            ("document", JsonSerializer.Serialize(collection)));
    }

    /// <summary>Creates a published collection as a copy of another one.</summary>
    public async Task CopyCollectionAsync(string id, string copy)
    {
        var collection = (await ReadAsync("SELECT document FROM catalogue.collections WHERE id = @id", ("id", id)))!;
        await CreateCollectionAsync(
            copy,
            collection["names"]!["uz"]!.GetValue<string>(),
            [.. collection["productIds"]!.AsArray().Select(product => product!.GetValue<string>())]);
    }

    /// <summary>Deletes a collection.</summary>
    public Task DeleteCollectionAsync(string id)
    {
        return RunAsync("DELETE FROM catalogue.collections WHERE id = @id", ("id", id));
    }

    private Task SnapshotAsync(string id)
    {
        return RunAsync(
            """
            INSERT INTO catalogue.product_revisions (id, product_id, revision, saved_at, summary, document)
            SELECT uuidv7(), id, revision, updated_at, 'Saved by an earlier build', document FROM catalogue.products WHERE id = @id
            """,
            ("id", id));
    }

    // Text as the host writes it, so an unchanged field compares equal.
    private static string ToText(JsonNode document)
    {
        return document.ToJsonString();
    }

    private async Task<JsonNode?> ReadAsync(string sql, params (string Name, object Value)[] values)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = Command(sql, connection, values);
        return JsonNode.Parse((string)(await command.ExecuteScalarAsync())!);
    }

    private async Task RunAsync(string sql, params (string Name, object Value)[] values)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = Command(sql, connection, values);
        var changed = await command.ExecuteNonQueryAsync();
        if (values.Length > 0)
        {
            changed.Should().Be(1, "an earlier build changes the row a test names");
        }
    }

    private static NpgsqlCommand Command(string sql, NpgsqlConnection connection, (string Name, object Value)[] values)
    {
        var command = new NpgsqlCommand(sql, connection);
        foreach (var (name, value) in values)
        {
            command.Parameters.AddWithValue(name, value);
        }

        if (sql.Contains("@now", StringComparison.Ordinal))
        {
            command.Parameters.AddWithValue("now", DateTimeOffset.UtcNow);
        }

        return command;
    }
}
