using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>What a save over an older revision answers: the current revision and everyone who saved since.</summary>
public sealed class StaleSaveTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    private const string Owner = "Preparation fixture";

    [Fact]
    public async Task Draft_ShouldNameTheCurrentRevisionAndWhoSavedSince()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        using var colleague = shop.Colleague("Second owner");
        var drafts = $"/api/organizations/{shop.Owner.OrganizationId}/drafts";
        var created = await shop.Client.PostAsJsonAsync(drafts, Input(shop.Brand, "One", null));
        var path = $"{drafts}/{(await CommerceShop.DataAsync(created)).GetProperty("id").GetGuid()}";
        Task<HttpResponseMessage> SaveAsync(HttpClient client, string caption, int revision) =>
            client.PutAsJsonAsync(path, Input(shop.Brand, caption, revision));
        await CommerceShop.DataAsync(await SaveAsync(shop.Client, "Two", 1));
        await CommerceShop.DataAsync(await SaveAsync(colleague, "Three", 2));
        await CommerceShop.DataAsync(await SaveAsync(shop.Client, "Four", 3));

        var problem = await StaleAsync(await SaveAsync(shop.Client, "Old", 1));

        problem.GetProperty("currentRevision").GetInt32().Should().Be(4);
        Saves(problem).Should().Equal((Owner, 2, 4), ("Second owner", 1, 3));
        problem.GetProperty("savedSince")[0].GetProperty("personId").GetString().Should().Be(shop.Owner.UserId);
        problem.GetProperty("savedSince")[0].GetProperty("lastSavedAtUtc").GetDateTimeOffset()
            .Should().BeCloseTo(DateTimeOffset.UtcNow, TimeSpan.FromMinutes(5));
        problem.GetProperty("detail").GetString().Should().Contain("Current revision is 4");

        // The revision the answer named takes the text, and only a later save refuses it again.
        await CommerceShop.DataAsync(await SaveAsync(shop.Client, "Old", 4));
        problem = await StaleAsync(await SaveAsync(colleague, "Older", 4));
        Saves(problem).Should().Equal((Owner, 1, 5));
    }

    [Fact]
    public async Task Products_ShouldNameTheCurrentRevisionAndWhoSavedSince()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        using var colleague = shop.Colleague("Second owner");
        var snapshot = (await shop.DraftAsync()).GetProperty("snapshot");
        await CommerceShop.DataAsync(await colleague.PutAsJsonAsync(shop.Path, new { expectedRevision = 1, snapshot }));

        var problem = await StaleAsync(
            await shop.Client.PutAsJsonAsync(shop.Path, new { expectedRevision = 1, snapshot }));
        var neverSaved = await StaleAsync(
            await shop.Client.PutAsJsonAsync(shop.Path, new { expectedRevision = 0, snapshot }));

        problem.GetProperty("currentRevision").GetInt32().Should().Be(2);
        Saves(problem).Should().Equal(("Second owner", 1, 2));
        Saves(neverSaved).Should().Equal(("Second owner", 1, 2), (Owner, 1, 1));
        await CommerceShop.DataAsync(
            await shop.Client.PutAsJsonAsync(shop.Path, new { expectedRevision = 2, snapshot }));
    }

    private static object Input(Guid brand, string caption, int? expectedRevision) => new
    {
        brandId = brand,
        title = "Autumn",
        caption,
        language = "en",
        destination = "Telegram",
        sourceNotes = "",
        mediaIds = Array.Empty<Guid>(),
        expectedRevision,
    };

    private static async Task<JsonElement> StaleAsync(HttpResponseMessage response)
    {
        using (response)
        {
            var body = await response.Content.ReadAsStringAsync();
            response.StatusCode.Should().Be(HttpStatusCode.Conflict, body);
            var problem = JsonDocument.Parse(body).RootElement.Clone();
            problem.GetProperty("code").GetString().Should().Be("Conflict");
            problem.GetProperty("reason").GetString().Should().Be("revision_stale");
            return problem;
        }
    }

    private static IEnumerable<(string?, int, int)> Saves(JsonElement problem) =>
        problem.GetProperty("savedSince").EnumerateArray().Select(author => (
            author.GetProperty("person").GetString(),
            author.GetProperty("revisions").GetInt32(),
            author.GetProperty("lastRevision").GetInt32()));
}
