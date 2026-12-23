using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Application.Access.Models;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>The lists of designs, drafts and images name their whole size, and a design names its cover.</summary>
public sealed class WorkspaceListTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Designs_ShouldAllBeReachable_BeyondTheLargestPage()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var designs = $"{Organization(owner)}/design-documents";
        var saved = new List<Guid>();
        for (var index = 0; index < 103; index++)
        {
            saved.Add((await DataAsync(await client.PostAsJsonAsync(
                designs,
                new
                {
                    kind = index < 101 ? "catalogue" : "business-card",
                    title = $"Design {index}",
                    snapshot = new { },
                })))
                .GetProperty("id").GetGuid());
        }
        await DataAsync(await client.PostAsJsonAsync($"{designs}/{saved[0]}/archive", new { expectedRevision = 1 }));

        using var first = await client.GetAsync($"{designs}?limit=100");
        using var second = await client.GetAsync($"{designs}?limit=100&offset=100");
        using var catalogues = await client.GetAsync($"{designs}?kind=catalogue&limit=1");
        using var everything = await client.GetAsync($"{designs}?includeArchived=true&limit=1");

        Total(first).Should().Be(102);
        Total(second).Should().Be(102);
        Total(catalogues).Should().Be(100);
        Total(everything).Should().Be(103);
        (await IdsAsync(first)).Concat(await IdsAsync(second)).Should().BeEquivalentTo(saved.Skip(1));
    }

    [Fact]
    public async Task DraftsAndImages_ShouldNameHowManyThereAre()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var path = Organization(owner);
        var brands = new List<Guid>();
        foreach (var name in new[] { "First", "Second" })
        {
            brands.Add((await DataAsync(await client.PostAsJsonAsync($"{path}/brands", new { name, timeZone = "UTC" })))
                .GetProperty("id").GetGuid());
        }
        foreach (var brandId in new[] { brands[0], brands[0], brands[1] })
        {
            await DataAsync(await client.PostAsJsonAsync($"{path}/drafts", new
            {
                brandId,
                title = "Counted",
                caption = "Caption",
                language = "en",
                destination = "manual",
                sourceNotes = "",
                mediaIds = Array.Empty<Guid>(),
            }));
        }
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(ConfiguredDeskHost.Png()), "file", "fixture.png");
        form.Add(new StringContent("Generated test pixels"), "provenance");
        await DataAsync(await client.PostAsync($"{path}/media", form));

        using var drafts = await client.GetAsync($"{path}/drafts");
        using var ofOneBrand = await client.GetAsync($"{path}/drafts?brandId={brands[1]}");
        using var media = await client.GetAsync($"{path}/media");

        Total(drafts).Should().Be(3);
        Total(ofOneBrand).Should().Be(1);
        Total(media).Should().Be(1);
    }

    [Fact]
    public async Task Designs_ShouldNameTheirCover_FromTheFirstActivePage()
    {
        var owner = await fixture.CreateOwnerAsync();
        using var client = await fixture.LoginAsync(owner);
        var path = Organization(owner);
        var brand = Guid.NewGuid();
        var hash = new string('a', 64);
        var other = new string('b', 64);
        object Image(string sha) => new { type = "image", src = $"{path}/brands/{brand}/commerce/media/{sha}" };
        var covers = new Dictionary<string, object>
        {
            ["photo"] = new
            {
                pages = new object[]
                {
                    new { id = "hidden", isActive = false, background = "#111111", elements = new[] { Image(other) } },
                    new
                    {
                        id = "cover",
                        background = "#F4F1EA",
                        elements = new[] { new { type = "text", src = (string?)null }, Image(hash), Image(other) },
                    },
                },
            },
            ["plain"] = new { pages = new[] { new { id = "cover", background = "#FFFFFF" } } },
            ["odd"] = new { pages = new object?[] { 7, null }, locale = 5 },
            ["odd elements"] = new
            {
                pages = new[] { new { background = 3, elements = new object?[] { null, 4, "x" } } },
            },
            ["no array"] = new { pages = new { id = "cover" } },
            ["none"] = new { text = "No pages" },
        };
        foreach (var (title, snapshot) in covers)
        {
            await DataAsync(await client.PostAsJsonAsync(
                $"{path}/design-documents",
                new { kind = "business-card", title, snapshot }));
        }

        using var response = await client.GetAsync($"{path}/design-documents");
        var designs = (await DataAsync(response)).EnumerateArray()
            .ToDictionary(item => item.GetProperty("title").GetString()!);

        var photo = designs["photo"].GetProperty("cover");
        photo.GetProperty("background").GetString().Should().Be("#F4F1EA");
        photo.GetProperty("imageSha256").GetString().Should().Be(hash);
        photo.GetProperty("brandId").GetGuid().Should().Be(brand);
        var plain = designs["plain"].GetProperty("cover");
        plain.GetProperty("background").GetString().Should().Be("#FFFFFF");
        plain.TryGetProperty("imageSha256", out _).Should().BeFalse();
        designs["no array"].TryGetProperty("cover", out _).Should().BeFalse();
        designs["none"].TryGetProperty("cover", out _).Should().BeFalse();
    }

    private static string Organization(OrganizationAccess access) => $"/api/organizations/{access.OrganizationId}";

    private static int Total(HttpResponseMessage response) =>
        int.Parse(response.Headers.GetValues("X-Total-Count").Single(), CultureInfo.InvariantCulture);

    private static async Task<IEnumerable<Guid>> IdsAsync(HttpResponseMessage response) =>
        (await DataAsync(response)).EnumerateArray().Select(item => item.GetProperty("id").GetGuid());

    private static async Task<JsonElement> DataAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.OK, body);
        return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
    }
}
