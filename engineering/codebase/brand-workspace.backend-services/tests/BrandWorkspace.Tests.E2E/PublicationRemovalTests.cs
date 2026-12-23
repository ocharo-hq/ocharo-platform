using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AwesomeAssertions;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>What a publish refuses to take off the public site, and approving several editions at once.</summary>
public sealed class PublicationRemovalTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task TwoLiveCatalogues_ShouldPublishTogether_WhenBothWerePreparedAgain(bool byEdition)
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var (summer, winter) = await PrepareTwoAgainAsync(shop);

        using var refused = await shop.SendPublishAsync(winter);
        var problem = await ProblemAsync(refused);
        problem.GetProperty("reason").GetString().Should().Be("publication_would_remove");
        problem.GetProperty("removed").EnumerateArray().Select(item => item.GetString())
            .Should().Equal("catalogue 'summer' (en)");
        problem.GetProperty("approvableEditionIds").EnumerateArray().Select(item => item.GetGuid())
            .Should().Equal(summer.Id);
        problem.GetProperty("detail").GetString().Should()
            .StartWith("Publishing would remove catalogue 'summer' (en) from the public site.")
            .And.Contain("approve");

        using var published = byEdition
            ? await shop.SendPublishAsync(winter, editionIds: summer.Id)
            : await shop.SendReleaseAsync(winter.Revision, editionIds: [summer.Id, winter.Id]);

        published.StatusCode.Should().Be(HttpStatusCode.OK, await published.Content.ReadAsStringAsync());
        var catalogue = await shop.PublicAsync("en");
        CommerceShop.Slugs(catalogue).Should().BeEquivalentTo("summer", "winter");
        catalogue.GetProperty("catalogues").EnumerateArray().Select(item => item.GetProperty("id").GetGuid())
            .Should().BeEquivalentTo([summer.Id, winter.Id], "both new editions went live, not the earlier ones");
    }

    [Fact]
    public async Task NamedEditions_ShouldBeCheckedLikeOne()
    {
        var shop = await CommerceShop.OpenAsync(fixture, "vest", "coat");
        var (summer, winter) = await PrepareTwoAgainAsync(shop, winterProduct: "coat");

        using var unknown = await shop.SendPublishAsync(
            summer with { Revision = winter.Revision },
            false,
            Guid.NewGuid());
        await fixture.SetRoleAsync(shop.Owner, "editor");
        using var editor = await shop.SendReleaseAsync(winter.Revision, false, summer.Id, winter.Id);
        await fixture.SetRoleAsync(shop.Owner, "owner");
        var revision = await shop.EditAsync(snapshot => CommerceShop.Unapprove(snapshot, "coat", "en"));
        using var ineligible = await shop.SendReleaseAsync(revision, true, summer.Id, winter.Id);

        unknown.StatusCode.Should().Be(HttpStatusCode.NotFound);
        editor.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        ineligible.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ineligible.Content.ReadAsStringAsync()).Should().Contain("winter");
        var draft = await shop.DraftAsync();
        draft.GetProperty("revision").GetInt32().Should().Be(revision, "a refused publish approves nothing");
        draft.GetProperty("snapshot").GetProperty("catalogueEditions").EnumerateArray()
            .Should().OnlyContain(edition => !edition.GetProperty("approvedForPublication").GetBoolean());
    }

    [Fact]
    public async Task Refusal_ShouldNotAdviseAnApproval_WhenNoneWouldKeepTheCatalogue()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var design = await shop.DesignAsync("season", "en");
        await shop.PublishAsync(await shop.AttachAsync(design, 1));
        await shop.SaveDesignAsync(design, 1, "autumn", "en");

        using var refused = await shop.SendPublishAsync(await shop.AttachAsync(design, 2));

        var problem = await ProblemAsync(refused);
        problem.GetProperty("removed").EnumerateArray().Select(item => item.GetString())
            .Should().Equal("catalogue 'season' (en)");
        problem.GetProperty("approvableEditionIds").GetArrayLength().Should().Be(0);
        problem.GetProperty("detail").GetString().Should().Contain("allowRemovals").And.NotContain("pprove");
    }

    [Fact]
    public async Task Publish_ShouldNameTheProductAndThePdf_WhenAProductLeavesALanguage()
    {
        var shop = await CommerceShop.OpenAsync(fixture, "vest", "coat");
        var design = await shop.DesignAsync("season", "en", pdf: true, "vest", "coat");
        await shop.PublishAsync(await shop.AttachAsync(design, 1, pdf: true));
        var revision = await shop.EditAsync(snapshot => CommerceShop.Unapprove(snapshot, "coat", "en"));

        using var refused = await shop.SendReleaseAsync(revision);

        (await RemovedAsync(refused)).Should().Equal("the PDF of catalogue 'season' (en)", "product 'coat' (en)");
        (await shop.PublicAsync("en")).GetProperty("products").GetArrayLength().Should().Be(2);
        using var allowed = await shop.SendReleaseAsync(revision, allowRemovals: true);
        allowed.StatusCode.Should().Be(HttpStatusCode.OK, await allowed.Content.ReadAsStringAsync());
        (await shop.PublicAsync("en")).GetProperty("products").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Publish_ShouldNameTheProduct_WhenOnlyTheCatalogueDropsIt()
    {
        var shop = await CommerceShop.OpenAsync(fixture, "vest", "coat");
        var design = await shop.DesignAsync("season", "en", pdf: true, "vest", "coat");
        await shop.PublishAsync(await shop.AttachAsync(design, 1, pdf: true));
        await shop.SaveDesignAsync(design, 1, "season", "en", pdf: true, "vest");
        var withoutCoat = await shop.AttachAsync(design, 2, pdf: true);

        using var refused = await shop.SendPublishAsync(withoutCoat);

        (await RemovedAsync(refused)).Should().Equal("product 'coat' from catalogue 'season' (en)");
    }

    [Fact]
    public async Task Publish_ShouldNameTheLanguage_WhenEveryProductOfItLeaves()
    {
        var shop = await CommerceShop.OpenAsync(fixture, "vest", "coat");
        await shop.ReleaseAsync(1);
        var revision = await shop.EditAsync(snapshot =>
        {
            CommerceShop.Unapprove(snapshot, "vest", "ru");
            CommerceShop.Unapprove(snapshot, "coat", "ru");
        });

        using var refused = await shop.SendReleaseAsync(revision);

        (await RemovedAsync(refused)).Should().Equal("every product in ru");
        (await shop.PublicAsync("ru")).GetProperty("products").GetArrayLength().Should().Be(2);
    }

    [Fact]
    public async Task RepeatedRevision_ShouldNameTheReleaseThatHoldsIt()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var first = await shop.ReleaseAsync(1);
        var revision = await shop.SaveProductsAsync(1, "Changed", "vest");
        await shop.ReleaseAsync(revision);

        using var live = await shop.SendReleaseAsync(revision);
        using var back = await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null);
        back.StatusCode.Should().Be(HttpStatusCode.OK, await back.Content.ReadAsStringAsync());
        using var held = await shop.SendReleaseAsync(revision);

        (await ProblemAsync(live)).GetProperty("detail").GetString()
            .Should().Be("Release 2 of this draft revision is already live.");
        (await ProblemAsync(held)).GetProperty("detail").GetString()
            .Should().Be("Release 2 already holds this draft revision and is not live; activate it instead.");
    }

    /// <summary>Publishes two web catalogues, then prepares each again, so both wait for approval.</summary>
    private static async Task<(CommerceShop.Attached Summer, CommerceShop.Attached Winter)> PrepareTwoAgainAsync(
        CommerceShop shop,
        string winterProduct = "vest")
    {
        var summer = await shop.DesignAsync("summer", "en");
        var winter = await shop.DesignAsync("winter", "en", products: winterProduct);
        await shop.PublishAsync(await shop.AttachAsync(summer, 1));
        await shop.PublishAsync(await shop.AttachAsync(winter, 1));
        await shop.SaveDesignAsync(summer, 1, "summer", "en");
        await shop.SaveDesignAsync(winter, 1, "winter", "en", products: winterProduct);
        return (await shop.AttachAsync(summer, 2), await shop.AttachAsync(winter, 2));
    }

    private static async Task<IEnumerable<string?>> RemovedAsync(HttpResponseMessage response) =>
        (await ProblemAsync(response)).GetProperty("removed").EnumerateArray().Select(item => item.GetString());

    private static async Task<JsonElement> ProblemAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.Conflict, body);
        return JsonDocument.Parse(body).RootElement.Clone();
    }
}
