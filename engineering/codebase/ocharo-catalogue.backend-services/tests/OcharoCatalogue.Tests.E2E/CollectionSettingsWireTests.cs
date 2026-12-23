using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The HTTP wire of a collection delete at a revision, and of settings bodies the save refuses.</summary>
public sealed class CollectionSettingsWireTests
{
    [Fact]
    public async Task Delete_ShouldNeedTheCurrentRevision_WhenACollectionIsRemoved()
    {
        await using var host = CatalogueHost.Create(new Dictionary<string, string?>());
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var body = new { expectedRevision = (int?)null, id = "wave-1", names = new { uz = "Wave" } };
        (await client.PostAsJsonAsync("/api/catalogue/collections", body)).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.PutAsJsonAsync("/api/catalogue/collections/wave-1", new { expectedRevision = 1, names = new { uz = "Wave two" } }))
            .StatusCode.Should().Be(HttpStatusCode.OK);

        using var unstated = await client.DeleteAsync("/api/catalogue/collections/wave-1");
        using var stale = await client.DeleteAsync("/api/catalogue/collections/wave-1?expectedRevision=1");
        using var kept = await client.GetAsync("/api/catalogue/collections/wave-1");
        using var current = await client.DeleteAsync("/api/catalogue/collections/wave-1?expectedRevision=2");
        using var gone = await client.DeleteAsync("/api/catalogue/collections/wave-1?expectedRevision=2");

        unstated.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        kept.StatusCode.Should().Be(HttpStatusCode.OK);
        current.StatusCode.Should().Be(HttpStatusCode.NoContent);
        gone.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("""[{"key":"nimcha","uz":"Nimcha","ru":"","en":""}]""", """["S",null]""", "[]")]
    [InlineData("""[{"key":"nimcha","uz":"Nimcha","ru":"","en":""}]""", "[]", "[null]")]
    [InlineData("[null]", "[]", "[]")]
    [InlineData("""[{"key":null,"uz":"Nimcha","ru":"","en":""}]""", "[]", "[]")]
    [InlineData("""[{"key":"nimcha\n","uz":"Nimcha","ru":"","en":""}]""", "[]", "[]")]
    public async Task SettingsSave_ShouldAnswerBadRequest_WhenABodyHoldsNullsOrABrokenKey(
        string garmentTypes,
        string sizePreset,
        string contactLines)
    {
        await using var host = CatalogueHost.Create(new Dictionary<string, string?>());
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var body = $$"""
            {"expectedRevision":0,"settings":{"brandName":"Ocharo","currency":"UZS","garmentTypes":{{garmentTypes}},
            "sizePreset":{{sizePreset}},"contactLines":{{contactLines}} } }
            """;

        using var response = await client.PutAsync("/api/catalogue/settings", new StringContent(body, Encoding.UTF8, "application/json"));
        var saved = (await client.GetFromJsonAsync<JsonElement>("/api/catalogue/settings")).GetProperty("data");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
        saved.GetProperty("revision").GetInt32().Should().Be(0);
    }
}
