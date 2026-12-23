using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using BrandWorkspace.Application.Access.Models;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A search of saved designs reads titles and public addresses, and names how many it found in all.</summary>
public sealed class DesignSearchTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task Search_ShouldFindTitlesAndAddresses_InAnyCase()
    {
        var (path, client) = await OpenAsync();
        await SaveAsync(client, path, "Silk market", "bazaar");
        await SaveAsync(client, path, "Autumn", "silk-winter");
        await SaveAsync(client, path, "Каталог Весна", "spring");
        await SaveAsync(client, path, "Linen", "linen");
        await SaveAsync(client, path, "Silk card", null, "business-card");
        await SaveAsync(await StrangerAsync(), await StrangerPathAsync(), "Silk of somebody else", "silk-other");

        (await FindAsync(client, path, "SILK")).Should().BeEquivalentTo("Silk market", "Autumn", "Silk card");
        (await FindAsync(client, path, "silk", "&kind=catalogue")).Should().BeEquivalentTo("Silk market", "Autumn");
        (await FindAsync(client, path, " весна ")).Should().Equal("Каталог Весна");
        (await FindAsync(client, path, "nothing like it")).Should().BeEmpty();
        (await FindAsync(client, path, "  ")).Should().HaveCount(5, "a blank search is none");
    }

    [Fact]
    public async Task Search_ShouldTakeItsWildcardsAsCharacters()
    {
        var (path, client) = await OpenAsync();
        await SaveAsync(client, path, "Sale 50% off", "sale");
        await SaveAsync(client, path, "Sale 500 off", "sale-more");
        await SaveAsync(client, path, @"Back\slash_ed", "back");
        await SaveAsync(client, path, "Backslashed", "back-2");

        (await FindAsync(client, path, "50%")).Should().Equal("Sale 50% off");
        (await FindAsync(client, path, "h_e")).Should().Equal(@"Back\slash_ed");
        (await FindAsync(client, path, @"k\s")).Should().Equal(@"Back\slash_ed");
    }

    [Fact]
    public async Task Search_ShouldNameItsTrueTotal_AndPage()
    {
        var (path, client) = await OpenAsync();
        for (var index = 1; index <= 5; index++) await SaveAsync(client, path, $"Season {index}", $"season-{index}");
        await SaveAsync(client, path, "Linen", "linen");
        var archived = await SaveAsync(client, path, "Season gone", "season-gone");
        await CommerceShop.DataAsync(
            await client.PostAsJsonAsync($"{path}/{archived}/archive", new { expectedRevision = 1 }));

        using var first = await client.GetAsync($"{path}?search=season&limit=2");
        using var middle = await client.GetAsync($"{path}?search=season&limit=2&offset=2");
        using var last = await client.GetAsync($"{path}?search=season&limit=2&offset=4");

        Total(first).Should().Be(5);
        Total(last).Should().Be(5);
        (await TitlesAsync(first)).Concat(await TitlesAsync(middle)).Concat(await TitlesAsync(last))
            .Should().BeEquivalentTo("Season 1", "Season 2", "Season 3", "Season 4", "Season 5");
    }

    [Fact]
    public async Task Search_ShouldFollowTheAddressADesignIsSavedWith()
    {
        var (path, client) = await OpenAsync();
        var design = await SaveAsync(client, path, "Season", "old-address");

        await CommerceShop.DataAsync(await client.PutAsJsonAsync(
            $"{path}/{design}",
            new { title = "Season", expectedRevision = 1, snapshot = Snapshot("new-address") }));

        (await FindAsync(client, path, "new-address")).Should().Equal("Season");
        (await FindAsync(client, path, "old-address")).Should().BeEmpty();
    }

    [Fact]
    public async Task Search_ShouldRefuseTextNoTitleCouldHold()
    {
        var (path, client) = await OpenAsync();

        using var tooLong = await client.GetAsync($"{path}?search={new string('a', 161)}");
        using var control = await client.GetAsync($"{path}?search=a%00b");

        tooLong.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        control.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    private OrganizationAccess? stranger;

    private async Task<HttpClient> StrangerAsync() =>
        await fixture.LoginAsync(stranger ??= await fixture.CreateOwnerAsync());

    private async Task<string> StrangerPathAsync() => Path(stranger ??= await fixture.CreateOwnerAsync());

    private async Task<(string Path, HttpClient Client)> OpenAsync()
    {
        var owner = await fixture.CreateOwnerAsync();
        return (Path(owner), await fixture.LoginAsync(owner));
    }

    private static string Path(OrganizationAccess owner) =>
        $"/api/organizations/{owner.OrganizationId}/design-documents";

    private static async Task<Guid> SaveAsync(
        HttpClient client,
        string path,
        string title,
        string? slug,
        string kind = "catalogue") =>
        (await CommerceShop.DataAsync(await client.PostAsJsonAsync(
            path,
            new { kind, title, snapshot = slug is null ? new { kind } : Snapshot(slug) })))
            .GetProperty("id")
            .GetGuid();

    /// <summary>Writes the least a catalogue with a public address needs.</summary>
    private static object Snapshot(string slug) => new
    {
        kind = "catalogue",
        locale = "en",
        pages = Array.Empty<object>(),
        catalogue = new
        {
            slug,
            description = "",
            isActive = true,
            outputs = new { web = true, pdf = false },
            web = new { theme = "grid", pages = Array.Empty<object>() },
        },
    };

    private static async Task<IReadOnlyList<string>> FindAsync(
        HttpClient client,
        string path,
        string search,
        string more = "")
    {
        using var response = await client.GetAsync($"{path}?search={Uri.EscapeDataString(search)}{more}");
        var titles = await TitlesAsync(response);
        Total(response).Should().Be(titles.Count);
        return titles;
    }

    private static async Task<IReadOnlyList<string>> TitlesAsync(HttpResponseMessage response) =>
        (await CommerceShop.DataAsync(response)).EnumerateArray()
            .Select(item => item.GetProperty("title").GetString()!)
            .ToList();

    private static int Total(HttpResponseMessage response) =>
        int.Parse(response.Headers.GetValues("X-Total-Count").Single(), CultureInfo.InvariantCulture);
}
