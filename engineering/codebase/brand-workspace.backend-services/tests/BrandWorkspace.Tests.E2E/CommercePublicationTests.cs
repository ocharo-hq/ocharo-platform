using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using AwesomeAssertions;
using BrandWorkspace.Domain.Commerce.Models;
using OcharoBrand.Domain.Brand;
using OcharoCatalogue.Domain.Catalogue.Models;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>What a release serves: languages of one design, removals, reactivation and hostile drafts.</summary>
public sealed class CommercePublicationTests(PreparationDatabaseFixture fixture)
    : IClassFixture<PreparationDatabaseFixture>
{
    [Fact]
    public async Task OneDesignInTwoLanguages_ShouldKeepBoth_AndARenameShouldOnlyReplaceItsOwnLanguage()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var design = await shop.DesignAsync("season", "en");
        await shop.PublishAsync(await shop.AttachAsync(design, 1));

        await shop.SaveDesignAsync(design, 1, "season", "ru");
        await shop.PublishAsync(await shop.AttachAsync(design, 2));

        var english = await shop.PublicAsync("en");
        CommerceShop.Slugs(english).Should().Equal("season");
        english.GetProperty("availableLocales").EnumerateArray().Select(item => item.GetString())
            .Should().BeEquivalentTo("en", "ru");

        await shop.SaveDesignAsync(design, 2, "season-ru", "ru");
        var renamed = await shop.AttachAsync(design, 3);
        using var refused = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/catalogue-editions/{renamed.Id}/publish",
            new { expectedRevision = renamed.Revision, note = "Renamed" });
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await refused.Content.ReadAsStringAsync()).Should().Contain("catalogue 'season' (ru)");

        await shop.PublishAsync(renamed, allowRemovals: true);
        CommerceShop.Slugs(await shop.PublicAsync("en")).Should().Equal("season");
        CommerceShop.Slugs(await shop.PublicAsync("ru")).Should().Equal("season-ru");
    }

    [Fact]
    public async Task Publish_ShouldRefuseToDropAServedCatalogue_WhenAnEditorPreparedItAgain()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var design = await shop.DesignAsync("season", "en");
        await shop.PublishAsync(await shop.AttachAsync(design, 1));
        await fixture.SetRoleAsync(shop.Owner, "editor");
        await shop.SaveDesignAsync(design, 1, "season", "en");
        var prepared = await shop.AttachAsync(design, 2);
        await fixture.SetRoleAsync(shop.Owner, "owner");

        using var refused = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases",
            new { expectedRevision = prepared.Revision, note = "Product change" });

        refused.StatusCode.Should().Be(HttpStatusCode.Conflict, await refused.Content.ReadAsStringAsync());
        CommerceShop.Slugs(await shop.PublicAsync("en")).Should().Equal("season");
        using var allowed = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases",
            new { expectedRevision = prepared.Revision, note = "Product change", allowRemovals = true });
        allowed.StatusCode.Should().Be(HttpStatusCode.OK, await allowed.Content.ReadAsStringAsync());
        CommerceShop.Slugs(await shop.PublicAsync("en")).Should().BeEmpty();
    }

    [Fact]
    public async Task Activate_ShouldBringAnEarlierReleaseBack_WhenTheLiveOneIsWithdrawn()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var first = await shop.ReleaseAsync(1);
        var draft = await shop.SaveProductsAsync(1, "Changed", "vest");
        var second = await shop.ReleaseAsync(draft);
        using var withdrawn = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases/{second}/withdraw",
            new { reason = "Wrong copy" });
        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var anonymous = fixture.Factory.CreateClient();
        var route = $"/api/public/v1/brands/{shop.Slug}";
        (await anonymous.GetAsync(route)).StatusCode.Should().Be(HttpStatusCode.NotFound);

        await fixture.SetRoleAsync(shop.Owner, "editor");
        using var editor = await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null);
        editor.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        await fixture.SetRoleAsync(shop.Owner, "owner");
        using var gone = await shop.Client.PostAsync($"{shop.Path}/releases/{second}/activate", null);
        gone.StatusCode.Should().Be(HttpStatusCode.NotFound, "a withdrawn release never returns");
        using var back = await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null);

        back.StatusCode.Should().Be(HttpStatusCode.OK, await back.Content.ReadAsStringAsync());
        var brand = await anonymous.GetFromJsonAsync<JsonElement>(route);
        brand.GetProperty("release").GetProperty("id").GetGuid().Should().Be(first);
    }

    [Fact]
    public async Task Releases_ShouldNameTheLiveOne()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var first = await shop.ReleaseAsync(1);
        var published = await CommerceShop.DataAsync(
            await shop.SendReleaseAsync(await shop.SaveProductsAsync(1, "Second", "vest")));
        var second = published.GetProperty("id").GetGuid();
        published.GetProperty("isLive").GetBoolean().Should().BeTrue();
        (await LiveAsync(shop)).Should().Equal((second, true), (first, false));

        var activated = await CommerceShop.DataAsync(
            await shop.Client.PostAsync($"{shop.Path}/releases/{first}/activate", null));
        activated.GetProperty("isLive").GetBoolean().Should().BeTrue();
        (await LiveAsync(shop)).Should().Equal((second, false), (first, true));

        using var withdrawn = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases/{first}/withdraw",
            new { reason = "Wrong copy" });
        withdrawn.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await LiveAsync(shop)).Should().Equal((second, false), (first, false));
    }

    [Fact]
    public async Task PublicRead_ShouldParseAReleaseOnce()
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var release = await shop.ReleaseAsync(1);
        using var anonymous = fixture.Factory.CreateClient();
        var route = $"/api/public/v1/brands/{shop.Slug}";
        var before = await anonymous.GetFromJsonAsync<JsonElement>(route);
        // Releases never change; this edit only shows whether the next read parses the row again.
        await using (var command = fixture.DataSource.CreateCommand(
            "UPDATE commerce.releases SET snapshot=jsonb_set(snapshot,'{identity,name}','\"Edited\"') WHERE id=$1"))
        {
            command.Parameters.AddWithValue(release);
            (await command.ExecuteNonQueryAsync()).Should().Be(1);
        }

        var after = await anonymous.GetFromJsonAsync<JsonElement>(route);

        after.GetProperty("identity").GetProperty("name").GetString()
            .Should().Be(before.GetProperty("identity").GetProperty("name").GetString());
    }

    [Theory]
    [InlineData("tiers")]
    [InlineData("issues")]
    [InlineData("nul")]
    [InlineData("stock")]
    public async Task Save_ShouldAnswer400_WhenTheDraftIsHostile(string fault)
    {
        var shop = await CommerceShop.OpenAsync(fixture);
        var current = await shop.DraftAsync();
        var snapshot = JsonNode.Parse(current.GetProperty("snapshot").GetRawText())!;
        var document = snapshot["products"]![0]!["document"]!.AsObject();
        switch (fault)
        {
            case "tiers":
                document["pricing"] = JsonNode.Parse("""{"currency":"UZS","status":"draft","tiers":[null]}""");
                break;
            case "issues":
                document["issues"] = JsonNode.Parse("[null]");
                break;
            case "nul":
                document["locales"]!["en"]!["name"] = "a\0b";
                break;
            default:
                document["sizes"] = JsonNode.Parse("""["M","L"]""");
                document["stock"] = JsonNode.Parse("""{"M":2147483647,"L":1}""");
                break;
        }

        using var saved = await shop.Client.PutAsJsonAsync(shop.Path, new { expectedRevision = 1, snapshot });

        saved.StatusCode.Should().Be(HttpStatusCode.BadRequest, await saved.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ReasonsAndCreativeText_ShouldAnswer400_WhenTheyHoldANul()
    {
        var shop = await CommerceShop.OpenAsync(fixture);

        using var note = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases",
            new { expectedRevision = 1, note = "a\0b" });
        var release = await shop.ReleaseAsync(1);
        using var reason = await shop.Client.PostAsJsonAsync(
            $"{shop.Path}/releases/{release}/withdraw",
            new { reason = "a\0b" });

        note.StatusCode.Should().Be(HttpStatusCode.BadRequest, await note.Content.ReadAsStringAsync());
        reason.StatusCode.Should().Be(HttpStatusCode.BadRequest, await reason.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Save_ShouldMeasureTheStoredDraft_NotItsEscapedForm()
    {
        var shop = await CommerceShop.OpenAsync(fixture);

        using var cyrillic = await shop.Client.PutAsJsonAsync(
            shop.Path,
            new { expectedRevision = 1, snapshot = Large(shop.Slug, 100, 'ю') });
        using var oversized = await shop.Client.PutAsJsonAsync(
            shop.Path,
            new { expectedRevision = 2, snapshot = Large(shop.Slug, 500, 'a') });

        cyrillic.StatusCode.Should().Be(HttpStatusCode.OK, "a million letters fit the limit as stored");
        oversized.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await oversized.Content.ReadAsStringAsync()).Should().Contain("Draft is too large.");
    }

    private static CommerceSnapshot Large(string slug, int products, char letter) => new()
    {
        Slug = slug,
        Identity = new BrandIdentity { Name = "Publication fixture" },
        Products = Enumerable.Range(0, products).Select(index => new CommerceProduct(new ProductDocument
        {
            Id = $"item-{index}",
            GarmentType = "vest",
            VariantCode = "v01",
            Status = "draft",
            Locales = new(
                ProductLocale.Empty(),
                new("draft", "n", null, null, new string(letter, 10_000)),
                ProductLocale.Empty()),
        })).ToArray(),
    };

    /// <summary>Lists the releases, newest first, each with whether it is the live one.</summary>
    private static async Task<IEnumerable<(Guid Id, bool IsLive)>> LiveAsync(CommerceShop shop) =>
        (await CommerceShop.DataAsync(await shop.Client.GetAsync($"{shop.Path}/releases")))
            .EnumerateArray()
            .Select(release => (release.GetProperty("id").GetGuid(), release.GetProperty("isLive").GetBoolean()))
            .ToList();
}
