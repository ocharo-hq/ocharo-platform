using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace OcharoBrand.Tests.E2E;

/// <summary>B7, B9: a saved link keeps its address; an empty or endless list is refused, never a 500.</summary>
public sealed class IdentityRulesTests : IAsyncLifetime
{
    private readonly SeededBrand brand = new();

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync() => await brand.DisposeAsync();

    [Fact]
    public async Task Save_ShouldKeepTheEscapedAddress_WhenALinkHoldsOne()
    {
        using var owner = await brand.OwnerAsync();
        const string address = "https://t.me/x?text=Salom%20Ocharo";

        var saved = await SeededBrand.DataAsync(await SaveAsync(owner, "links", new[] { new { key = "telegram", label = "Telegram", url = address } }));

        saved.GetProperty("draft").GetProperty("identity").GetProperty("links")[0].GetProperty("url").GetString().Should().Be(address);
    }

    [Theory]
    [InlineData("palette")]
    [InlineData("links")]
    public async Task Save_ShouldAnswer400_WhenAListHoldsAnEmptyEntry(string list)
    {
        using var owner = await brand.OwnerAsync();

        using var saved = await SaveAsync(owner, list, new object?[] { null });

        saved.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData(24, HttpStatusCode.OK)]
    [InlineData(25, HttpStatusCode.BadRequest)]
    public async Task Save_ShouldLimitEachListTo24(int count, HttpStatusCode expected)
    {
        using var owner = await brand.OwnerAsync();
        using var editor = await brand.OwnerAsync();
        var palette = Enumerable.Range(0, count).Select(index => new { key = $"shade-{index}", name = "Shade", hex = "#112233", role = "accent" });
        var links = Enumerable.Range(0, count).Select(index => new { key = $"link-{index}", label = "Link", url = $"https://ocharo.example/{index}" });

        using var colors = await SaveAsync(owner, "palette", palette);
        using var destinations = await SaveAsync(editor, "links", links);

        colors.StatusCode.Should().Be(expected);
        destinations.StatusCode.Should().Be(expected);
    }

    private static async Task<HttpResponseMessage> SaveAsync(HttpClient client, string field, object value)
    {
        var draft = await SeededBrand.GetAsync(client, "/api/brand/draft");
        var identity = JsonSerializer.Deserialize<Dictionary<string, object?>>(draft.GetProperty("draft").GetProperty("identity").GetRawText())!;
        identity[field] = value;
        return await client.PutAsJsonAsync("/api/brand/identity", new { expectedRevision = draft.GetProperty("revision").GetInt32(), identity });
    }
}
