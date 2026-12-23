using System.Net;
using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>The history of product releases is read a page at a time, newest first.</summary>
public sealed class ProductReleasePageTests : IAsyncLifetime
{
    private const string Releases = "/api/catalogue/releases";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient owner = null!;

    // Five releases, numbered from 1.
    public async Task InitializeAsync()
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        for (var price = 1; price <= 5; price++)
        {
            await new CatalogueEdits(owner).PriceAsync(price);
            await owner.PublishProductsAsync();
        }
    }

    public async Task DisposeAsync()
    {
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Theory]
    [InlineData("", "5 4 3 2 1", 1, 20)]
    [InlineData("?pageSize=2", "5 4", 1, 2)]
    [InlineData("?pageNumber=2&pageSize=2", "3 2", 2, 2)]
    [InlineData("?pageNumber=3&pageSize=2", "1", 3, 2)]
    [InlineData("?pageNumber=4&pageSize=2", "", 4, 2)]
    [InlineData("?pageNumber=2147483647&pageSize=100", "", 2147483647, 100)]
    [InlineData("?pageNumber=0&pageSize=0", "5", 1, 1)]
    [InlineData("?pageNumber=-1&pageSize=1000", "5 4 3 2 1", 1, 100)]
    public async Task Page_ShouldHoldTheReleasesAskedFor_WithTheTotal(string query, string revisions, int number, int size)
    {
        var page = await owner.DataAsync(Releases + query);

        string.Join(' ', page.GetProperty("items").EnumerateArray().Select(release => release.Text("revision"))).Should().Be(revisions);
        page.GetProperty("pageNumber").GetInt32().Should().Be(number);
        page.GetProperty("pageSize").GetInt32().Should().Be(size);
        page.GetProperty("totalCount").GetInt32().Should().Be(5);
    }

    [Fact]
    public async Task Release_ShouldReadTheSame_OnAPageAndAlone()
    {
        var row = (await owner.DataAsync($"{Releases}?pageNumber=5&pageSize=1")).GetProperty("items")[0];

        var alone = (await owner.DataAsync($"{Releases}/{row.Text("id")}")).GetProperty("release");

        row.GetRawText().Should().Be(alone.GetRawText());
        row.GetProperty("isLive").GetBoolean().Should().BeFalse("only the newest of all pages is live");
        row.EnumerateObject().Select(field => field.Name).Should().BeEquivalentTo(
            "id",
            "revision",
            "note",
            "productCount",
            "collectionCount",
            "publishedAtUtc",
            "publishedBy",
            "isMadeBySystem",
            "isLive",
            "hasSnapshot");
    }

    [Fact]
    public async Task Page_ShouldBeRefused_WhenItIsNoNumber()
    {
        var problem = await owner.ProblemAsync(HttpStatusCode.BadRequest, HttpMethod.Get, $"{Releases}?pageNumber=last");

        problem.ValueKind.Should().Be(JsonValueKind.Object);
    }
}
