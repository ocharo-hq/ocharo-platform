using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>A brand's releases come in pages without snapshots, one alone with it, and name who went back.</summary>
public sealed class ReleaseHistoryTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task List_ShouldComeInPagesWithoutSnapshots_AndNameHowManyThereAre()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        await ReleaseManyAsync(shop, 3);

        using var first = await shop.Client.GetAsync($"{shop.Path}/releases?limit=2");
        using var second = await shop.Client.GetAsync($"{shop.Path}/releases?limit=2&offset=2");

        Total(first).Should().Be(3);
        Total(second).Should().Be(3);
        var newest = (await CommerceShop.DataAsync(first)).EnumerateArray().ToList();
        newest.Select(Revision).Should().Equal(3, 2);
        newest.SelectMany(release => release.EnumerateObject()).Select(field => field.Name)
            .Should().NotContain("snapshot");
        newest.Select(release => release.GetProperty("isLive").GetBoolean()).Should().Equal(true, false);
        (await CommerceShop.DataAsync(second)).EnumerateArray().Select(Revision).Should().Equal(1);
    }

    [Theory]
    [InlineData("limit=0")]
    [InlineData("limit=101")]
    [InlineData("offset=-1")]
    public async Task List_ShouldRefuseAPageOutsideItsBounds(string page)
    {
        var shop = await CommerceShop.OpenAsync(fixture);

        using var refused = await shop.Client.GetAsync($"{shop.Path}/releases?{page}");

        refused.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task OneRelease_ShouldCarryItsSnapshot_WithdrawnOrNot_ToItsOrganizationOnly()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var (first, second) = await ReleaseTwoAsync(shop);
        using var withdrawn = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases/{first}/withdraw",
            new { reason = "Wrong copy" });
        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var earlier = await CommerceShop.DataAsync(await shop.Client.GetAsync($"{shop.Path}/releases/{first}"));
        var live = await CommerceShop.DataAsync(await shop.Client.GetAsync($"{shop.Path}/releases/{second}"));

        Name(earlier).Should().Be("Vest");
        earlier.TryGetProperty("withdrawnAt", out _).Should().BeTrue();
        earlier.GetProperty("isLive").GetBoolean().Should().BeFalse();
        Name(live).Should().Be("Second");
        live.GetProperty("isLive").GetBoolean().Should().BeTrue();

        var stranger = await CommerceShop.OpenAsync(fixture);
        using var foreign = await stranger.Client.GetAsync($"{stranger.Path}/releases/{second}");
        using var unknown = await shop.Client.GetAsync($"{shop.Path}/releases/{Guid.NewGuid()}");
        using var outside = await stranger.Client.GetAsync($"{shop.Path}/releases/{second}");
        foreign.StatusCode.Should().Be(HttpStatusCode.NotFound);
        unknown.StatusCode.Should().Be(HttpStatusCode.NotFound);
        outside.IsSuccessStatusCode.Should().BeFalse();
    }

    [Fact]
    public async Task Activation_ShouldRecordItsPersonAndTime_AndTheListShouldShowThem()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var (first, second) = await ReleaseTwoAsync(shop);
        var before = fixture.Factory.Clock.GetUtcNow();
        using var colleague = Colleague(shop, "Second owner");

        var activated = await CommerceShop.DataAsync(
            await colleague.PostAsync($"{shop.Path}/releases/{first}/activate", null));
        // Somebody who asks for what is live already changes nothing, so the first person stays named.
        await CommerceShop.DataAsync(await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null));

        activated.GetProperty("activatedBy").GetString().Should().Be("Second owner");
        activated.GetProperty("isLive").GetBoolean().Should().BeTrue();
        activated.TryGetProperty("snapshot", out _).Should().BeFalse();
        var listed = await ListAsync(shop);
        listed[first].GetProperty("activatedBy").GetString().Should().Be("Second owner");
        listed[first].GetProperty("activatedAt").GetDateTimeOffset().Should().BeOnOrAfter(before.AddSeconds(-1));
        listed[second].TryGetProperty("activatedBy", out _).Should().BeFalse("it was only published");
        listed[second].TryGetProperty("activatedAt", out _).Should().BeFalse();

        await CommerceShop.DataAsync(await shop.Client.PostAsync($"{shop.Path}/releases/{second}/activate", null));
        await CommerceShop.DataAsync(await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null));
        listed = await ListAsync(shop);
        listed[first].GetProperty("activatedBy").GetString().Should().Be("Preparation fixture", "the last one counts");
    }

    private static async Task<(Guid First, Guid Second)> ReleaseTwoAsync(CommerceShop shop)
    {
        var first = await shop.ReleaseAsync(1);
        return (first, await shop.ReleaseAsync(await shop.SaveProductsAsync(1, "Second", "vest")));
    }

    private static async Task ReleaseManyAsync(CommerceShop shop, int count)
    {
        var revision = 1;
        for (var release = 1; release <= count; release++)
        {
            if (release > 1) revision = await shop.SaveProductsAsync(revision, $"Edit {release}", "vest");
            await shop.ReleaseAsync(revision);
        }
    }

    /// <summary>Signs another owner of the shop's organization in.</summary>
    private HttpClient Colleague(CommerceShop shop, string name)
    {
        var subject = Guid.NewGuid().ToString("D");
        DeskTestHost.Register(new(subject, shop.Owner.OrganizationId, "owner", name, $"{subject}@example.test"));
        return DeskTestHost.CreateClient(fixture.Factory, subject);
    }

    private static async Task<Dictionary<Guid, JsonElement>> ListAsync(CommerceShop shop) =>
        (await CommerceShop.DataAsync(await shop.Client.GetAsync($"{shop.Path}/releases"))).EnumerateArray()
            .ToDictionary(release => release.GetProperty("id").GetGuid());

    private static int Total(HttpResponseMessage response) =>
        int.Parse(response.Headers.GetValues("X-Total-Count").Single(), CultureInfo.InvariantCulture);

    private static int Revision(JsonElement release) => release.GetProperty("revision").GetInt32();

    private static string? Name(JsonElement release) =>
        release.GetProperty("snapshot").GetProperty("identity").GetProperty("name").GetString();
}
