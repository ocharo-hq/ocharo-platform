using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Text the store cannot hold, half an emoji or a NUL, and text cut to a length.</summary>
public sealed class UnreadableTextTests : IAsyncDisposable
{
    private const string Products = "/api/catalogue/products";
    private const string Designs = "/api/catalogue/designs";
    private const string Shirt = "\U0001F455";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Theory]
    [InlineData("\"Spring selection\"", "\"Spring \\ud83d\"")]
    [InlineData("\"templateId\"", "\"note\":\"\\ud83d\",\"templateId\"")]
    [InlineData("\"templateId\"", "\"no\\ud83dte\":1,\"templateId\"")]
    [InlineData("[\"nimcha-v01\"]", "[\"nimcha-\\udc55\"]")]
    [InlineData("\"nimcha-v01\":1", "\"nimcha-\\ud83d\":1")]
    public async Task Design_ShouldBeRefused_WhenItHoldsHalfAnEmoji(string whole, string half)
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var snapshot = ReleaseSeeder.Snapshot().GetRawText();

        using var response = await client.PostAsync(Designs, Json(
            "{\"title\":\"Spring\",\"snapshot\":" + snapshot.Replace(whole, half, StringComparison.Ordinal) + "}"));

        snapshot.Should().Contain(whole);
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await DetailAsync(response)).Should().Contain("cannot be read");
    }

    [Fact]
    public async Task ChangeSummary_ShouldBeCutOnAWholeCharacter_WhenItIsTooLong()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var family = "\U0001F469\u200D\U0001F467";

        using var created = await client.PostAsJsonAsync(Products, new { garmentType = "nimcha", changeSummary = new string('a', 199) + Shirt });
        using var joined = await client.PostAsJsonAsync(Products, new { garmentType = "nimcha", changeSummary = new string('a', 197) + family });
        using var fits = await client.PostAsJsonAsync(Products, new { garmentType = "nimcha", changeSummary = new string('a', 198) + Shirt });

        created.StatusCode.Should().Be(HttpStatusCode.OK);
        (await SummaryAsync(client, "nimcha-v01")).Should().Be(new string('a', 199));
        (await SummaryAsync(client, "nimcha-v02")).Should().Be(new string('a', 197));
        (await SummaryAsync(client, "nimcha-v03")).Should().Be(new string('a', 198) + Shirt);
    }

    [Fact]
    public async Task ChangeSummary_ShouldBeRefused_WhenItHoldsANul()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);

        using var refused = await client.PostAsJsonAsync(Products, new { garmentType = "nimcha", changeSummary = "New\0fabric" });
        using var list = await client.GetAsync(Products);

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await refused.Content.ReadAsStringAsync()).Should().Contain("cannot be saved");
        (await ReadAsync(list)).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Duplicate_ShouldCutTheTitleOnAWholeCharacter_WhenItIsLong()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var title = new string('a', 149) + Shirt + "and more";
        using var saved = await client.PostAsJsonAsync(Designs, new { title, snapshot = ReleaseSeeder.Snapshot() });
        var id = (await ReadAsync(saved)).GetProperty("id").GetGuid();

        using var copied = await client.PostAsJsonAsync($"{Designs}/{id}/duplicate", new { });

        copied.StatusCode.Should().Be(HttpStatusCode.OK);
        (await ReadAsync(copied)).GetProperty("title").GetString().Should().Be(new string('a', 149) + " (copy)");
    }

    [Fact]
    public async Task Upload_ShouldBeSaved_WhenTheFileNameHoldsANul()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await client.PostAsJsonAsync(Products, new { garmentType = "nimcha" });
        using var form = new MultipartFormDataContent { { new StringContent("cutout"), "role" } };
        var file = new ByteArrayContent(CatalogueHarness.Png(90));
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        file.Headers.TryAddWithoutValidation("Content-Disposition", "form-data; name=\"file\"; filename*=UTF-8''fro%00nt.png");
        form.Add(file);

        using var uploaded = await client.PostAsync($"{Products}/nimcha-v01/media", form);

        uploaded.StatusCode.Should().Be(HttpStatusCode.OK);
        (await SummaryAsync(client, "nimcha-v01")).Should().Be("Added cutout image image");
    }

    [Theory]
    [InlineData("garmentType=%00")]
    [InlineData("garmentType=nimcha%00")]
    [InlineData("status=%00")]
    [InlineData("status=unknown")]
    public async Task Products_ShouldBeAnEmptyList_WhenAFilterMatchesNothing(string filter)
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await client.PostAsJsonAsync(Products, new { garmentType = "nimcha" });

        using var response = await client.GetAsync($"{Products}?{filter}");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await ReadAsync(response)).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Bulk_ShouldSkipTheId_WhenItHoldsANul()
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await client.PostAsJsonAsync(Products, new { garmentType = "nimcha" });

        using var response = await client.PostAsJsonAsync(
            $"{Products}/bulk/status",
            new { productIds = new[] { "nimcha\0", "nimcha-v01" }, status = "archived" });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var result = await ReadAsync(response);
        result.GetProperty("changed").GetInt32().Should().Be(1);
        result.GetProperty("skipped").GetArrayLength().Should().Be(1);
    }

    [Theory]
    [InlineData("page-cover.png")]
    [InlineData("page-cover.png/preview")]
    public async Task Asset_ShouldBeUnknown_WhenItsLanguageHoldsANul(string asset)
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);

        using var response = await client.GetAsync(
            $"/api/public/catalogue/editions/spring/assets/{asset}?locale=%00&release={Guid.NewGuid()}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    private static StringContent Json(string body)
    {
        return new StringContent(body, Encoding.UTF8, "application/json");
    }

    private static async Task<JsonElement> ReadAsync(HttpResponseMessage response)
    {
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("data");
    }

    private static async Task<string?> DetailAsync(HttpResponseMessage response)
    {
        return (await response.Content.ReadFromJsonAsync<JsonObject>())!["detail"]?.GetValue<string>();
    }

    private static async Task<string?> SummaryAsync(HttpClient client, string id)
    {
        using var response = await client.GetAsync($"{Products}/{id}/revisions");
        return (await ReadAsync(response))[0].GetProperty("summary").GetString();
    }
}
