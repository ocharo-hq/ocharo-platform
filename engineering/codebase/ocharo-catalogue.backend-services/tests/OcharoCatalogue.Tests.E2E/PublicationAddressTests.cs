using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Who holds a public address after a design moved to another one.</summary>
public sealed class PublicationAddressTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Publish_ShouldNameTheDesignHoldingTheAddress_WhenItKeptAnotherLanguageThere()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var first = await SaveAsync(client, null, "Spring 2026", "spring", "fr");
        await PublishAsync(client, seeder, first, 1);
        await SaveAsync(client, first, "Summer 2026", "summer", "en", 1);
        await PublishAsync(client, seeder, first, 2);
        var second = await SaveAsync(client, null, "Printemps", "spring", "fr");

        using var refused = await PublishAsync(client, seeder, second, 1);
        var detail = (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();
        using var withdrawn = await client.PostAsJsonAsync($"/api/catalogue/designs/{first}/withdraw", new { expectedRevision = 2 });
        using var published = await PublishAsync(client, seeder, second, 1);

        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        detail.Should().Be(
            "\"Summer 2026\" still publishes the address \"spring\" in this language (fr). "
            + "Withdraw that catalogue first, or give this one another address.");
        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent);
        published.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private static async Task<Guid> SaveAsync(
        HttpClient client,
        Guid? id,
        string title,
        string slug,
        string locale,
        int? expectedRevision = null)
    {
        var body = new { title, snapshot = ReleaseSeeder.Snapshot(slug, locale), expectedRevision };
        using var saved = id is null
            ? await client.PostAsJsonAsync("/api/catalogue/designs", body)
            : await client.PutAsJsonAsync($"/api/catalogue/designs/{id}", body);
        saved.EnsureSuccessStatusCode();
        return (await saved.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").GetProperty("id").GetGuid();
    }

    private static async Task<HttpResponseMessage> PublishAsync(
        HttpClient client,
        ReleaseSeeder seeder,
        Guid designId,
        int revision)
    {
        var release = await seeder.PrepareAsync(designId, revision);
        return await client.PostAsJsonAsync(
            $"/api/catalogue/designs/{designId}/releases/{release.Id}/publish",
            new { expectedRevision = revision });
    }
}
