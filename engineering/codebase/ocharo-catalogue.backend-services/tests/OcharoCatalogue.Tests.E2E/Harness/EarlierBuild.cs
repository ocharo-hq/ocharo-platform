using Npgsql;

namespace OcharoCatalogue.Tests.Harness;

/// <summary>Writes as the build before product releases does: its own columns, so no person and no release.</summary>
public sealed class EarlierBuild(string connectionString)
{
    /// <summary>Saves the seeded product at a new price for one piece.</summary>
    public Task SavePriceAsync(long price)
    {
        return SaveProductAsync("{pricing,tiers,0,unitPrice}", $"{price}", "active");
    }

    /// <summary>Saves the seeded product as a draft, which takes it off the site.</summary>
    public Task SaveAsDraftAsync()
    {
        return SaveProductAsync("{status}", "\"draft\"", "draft");
    }

    /// <summary>Saves the settings with another price note.</summary>
    public Task SavePriceNoteAsync(string note)
    {
        return RunAsync(
            """
            UPDATE catalogue.settings SET revision = revision + 1,
                document = jsonb_set(document::jsonb, '{priceNote}', to_jsonb(@note))::text
            """,
            ("note", note));
    }

    /// <summary>Saves a collection under another Uzbek name.</summary>
    public Task RenameCollectionAsync(string id, string name)
    {
        return RunAsync(
            """
            UPDATE catalogue.collections SET revision = revision + 1, updated_at = @now,
                document = jsonb_set(document::jsonb, '{names,uz}', to_jsonb(@name))::text
            WHERE id = @id
            """,
            ("name", name),
            ("id", id));
    }

    /// <summary>Creates a published collection as a copy of another one.</summary>
    public Task CopyCollectionAsync(string id, string copy)
    {
        return RunAsync(
            """
            INSERT INTO catalogue.collections (id, sort_order, revision, updated_at, document)
            SELECT @copy, sort_order, 1, @now, jsonb_set(document::jsonb, '{id}', to_jsonb(@copy))::text
            FROM catalogue.collections WHERE id = @id
            """,
            ("copy", copy),
            ("id", id));
    }

    /// <summary>Deletes a collection.</summary>
    public Task DeleteCollectionAsync(string id)
    {
        return RunAsync("DELETE FROM catalogue.collections WHERE id = @id", ("id", id));
    }

    private async Task SaveProductAsync(string member, string json, string status)
    {
        await RunAsync(
            """
            UPDATE catalogue.products SET revision = revision + 1, updated_at = @now, status = @status,
                document = jsonb_set(document::jsonb, @member::text[], @json::jsonb)::text
            WHERE id = @id
            """,
            ("member", member),
            ("json", json),
            ("status", status),
            ("id", ReleaseSeeder.ProductId));
        await RunAsync(
            """
            INSERT INTO catalogue.product_revisions (id, product_id, revision, saved_at, summary, document)
            SELECT uuidv7(), id, revision, updated_at, 'Saved by an earlier build', document FROM catalogue.products WHERE id = @id
            """,
            ("id", ReleaseSeeder.ProductId));
    }

    private async Task RunAsync(string sql, params (string Name, object Value)[] values)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(sql, connection);
        foreach (var (name, value) in values)
        {
            command.Parameters.AddWithValue(name, value);
        }

        if (sql.Contains("@now", StringComparison.Ordinal))
        {
            command.Parameters.AddWithValue("now", DateTimeOffset.UtcNow);
        }

        (await command.ExecuteNonQueryAsync()).Should().Be(1, "an earlier build changes the row a test names");
    }
}
