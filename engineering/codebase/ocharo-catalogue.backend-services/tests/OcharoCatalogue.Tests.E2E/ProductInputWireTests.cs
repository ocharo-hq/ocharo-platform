using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What the product and import routes make of a body no screen sends.</summary>
public sealed class ProductInputWireTests
{
    [Theory]
    [InlineData("""{"garmentType":"nimcha","sizes":[null]}""")]
    [InlineData("""{"garmentType":"nimcha","issues":[null]}""")]
    [InlineData("""{"garmentType":"nimcha","media":[null]}""")]
    [InlineData("""{"garmentType":"nimcha","pricing":{"currency":"UZS","status":"draft","tiers":[null]}}""")]
    public async Task Create_ShouldAnswerInvalid_WhenAListHoldsNull(string body)
    {
        await using var host = CatalogueHost.Create(new Dictionary<string, string?>());
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);

        using var response = await client.PostAsync("/api/catalogue/products", Json(body));

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Copy_ShouldDropALanguage_WhenItsCopyIsNull()
    {
        await using var host = CatalogueHost.Create(new Dictionary<string, string?>());
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        const string Draft = """{"status":"draft","name":"Nimcha"}""";
        await client.PostAsync("/api/catalogue/products", Json(
            "{\"garmentType\":\"nimcha\",\"locales\":{\"uz\":" + Draft + ",\"ru\":" + Draft + ",\"en\":" + Draft + ",\"additional\":{\"tr\":" + Draft + "}}}"));

        using var saved = await client.PutAsync("/api/catalogue/products/nimcha-v01/copy", Json(
            "{\"expectedRevision\":1,\"locales\":{\"uz\":" + Draft + ",\"ru\":" + Draft + ",\"en\":" + Draft + ",\"additional\":{\"tr\":null}}}"));
        var locales = (await saved.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data").GetProperty("locales");

        saved.StatusCode.Should().Be(HttpStatusCode.OK);
        locales.GetProperty("additional").EnumerateObject().Should().BeEmpty();
    }

    [Fact]
    public async Task Import_ShouldReadOnlyTheConfiguredFolder_WhenTheBodyNamesAnother()
    {
        var other = Path.Combine(Path.GetTempPath(), "ocharo-catalogue-source", Guid.NewGuid().ToString("N"));
        CatalogueHarness.WriteWorkspaceProduct(other, "nimcha-v06", "nimcha", 110_000, 60_000, 20);
        await using var host = CatalogueHost.Create(new Dictionary<string, string?>());
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);

        using var response = await client.PostAsJsonAsync("/api/catalogue/import/workspace", new { sourceRoot = other, updateExisting = true, includeReferenceImages = false });
        var detail = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString();
        var products = (await client.GetFromJsonAsync<JsonElement>("/api/catalogue/products")).GetProperty("data");

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        detail.Should().Be("No source folder is configured (Catalogue:SourceRoot).");
        products.GetArrayLength().Should().Be(0);
        Directory.Delete(other, true);
    }

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");
}
