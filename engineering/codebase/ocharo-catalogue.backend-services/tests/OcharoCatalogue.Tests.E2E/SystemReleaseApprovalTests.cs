using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A boot releases what earlier builds saved whole, or, once a person saved something, nothing new.</summary>
public sealed class SystemReleaseApprovalTests
{
    private const string First = ReleaseSeeder.ProductId;
    private const string Second = "nimcha-v02";
    private const string Upgraded = $"{First} Vest 250000, spring Bahor [{First}], Ask us";
    private const string Two = $"{First} Vest 250000, {Second} Vest 250000, spring Bahor [{First}], Ask us";
    private const string Releases = "/api/catalogue/releases";

    [Fact]
    public async Task Boot_ShouldLeaveTheFeedClosed_WhenAPersonSavedTheOnlyProduct()
    {
        using var store = await RestartedStore.CreateAsync();
        await store.OnHostAsync(_ => Task.CompletedTask);
        await using (var host = store.Boot())
        {
            using var editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
            await CreateActiveProductAsync(editor);
        }

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be("503", "nobody approved the product");
        releases.GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Boot_ShouldLeaveTheFeedClosed_WhenThisBuildFilledAnEmptyStoreItself()
    {
        using var store = await RestartedStore.CreateAsync();
        await store.OnHostAsync(_ => Task.CompletedTask, seed: true);

        var (feed, _) = await store.RestartAsync();

        feed.Should().Be("503", "no public site showed the product before");
    }

    [Fact]
    public async Task Boot_ShouldShowWhatTheFeedShowed_WhenAnEarlierBuildFilledTheStore()
    {
        using var store = await RestartedStore.CreateFromEarlierBuildAsync();

        var (feed, releases) = await store.RestartAsync();
        var (_, again) = await store.RestartAsync();

        feed.Should().Be(Upgraded);
        releases.GetArrayLength().Should().Be(1);
        releases[0].Text("note").Should().StartWith("First release");
        again.GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task FirstRelease_ShouldShowTheStoreWhole_WhenTheSettingsLostTheGarmentTypeOfAProduct()
    {
        using var store = await RestartedStore.CreateFromEarlierBuildAsync();
        var coat = new JsonObject { ["key"] = "palto", ["uz"] = "Palto", ["ru"] = "Пальто", ["en"] = "Coat" };
        await store.Earlier.SaveSettingsAsync(settings => settings["garmentTypes"] = new JsonArray(coat));
        await store.Earlier.CopyProductAsync(Second, product => product["garmentType"] = "palto");
        await using var host = store.Boot();
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);

        var text = await RestartedStore.FeedAsync(owner);
        var feed = JsonSerializer.Deserialize<JsonElement>(await owner.GetStringAsync("/api/public/catalogue?locale=en"));
        var changes = await owner.DataAsync($"{Releases}/changes");

        text.Should().Be(Two);
        feed.GetProperty("products").EnumerateArray().Select(product => product.Text("garmentName")).Should().Equal("nimcha", "Coat");
        feed.GetProperty("garmentTypes").EnumerateArray().Select(garment => garment.Text("key")).Should().Equal("palto");
        changes.GetProperty("hasChanges").GetBoolean().Should().BeFalse("the public sees all that is saved");
    }

    [Fact]
    public async Task FirstRelease_ShouldWaitForAPerson_WhenPeopleWorkedBeforeIt()
    {
        using var store = await RestartedStore.CreateFromEarlierBuildAsync();
        await store.Earlier.SaveStatusAsync("draft");
        await store.OnHostAsync(edits => edits.SaveSettingsAsync(settings => settings["priceNote"] = "Unapproved"));
        await store.Earlier.CopyProductAsync(Second, product => product["status"] = "active");

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be("503");
        releases.GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Boot_ShouldKeepEverySaveBack_WhenAPersonSavedOneOfThem()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SaveNoteAsync("Call the tailor");
        await store.OnHostAsync(edits => edits.PriceAsync(1, Second), CatalogueSignIn.Editor);
        var (feed, _) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(260_000);
        var (later, releases) = await store.RestartAsync();
        string?[] waiting = [];
        var published = "";
        await store.OnHostAsync(async edits =>
        {
            var changes = await edits.Client.DataAsync($"{Releases}/changes");
            waiting = changes.GetProperty("products").GetProperty("changed").EnumerateArray().Select(product => product.Text("id")).ToArray();
            await edits.Client.PublishProductsAsync();
            published = await RestartedStore.FeedAsync(edits.Client);
        });

        feed.Should().Be(Two);
        later.Should().Be(Two);
        releases.GetArrayLength().Should().Be(1);
        waiting.Should().Equal(First, Second);
        published.Should().StartWith($"{First} Vest 260000, {Second} Vest 1,");
    }

    [Theory]
    [InlineData("price")]
    [InlineData("status")]
    [InlineData("new product")]
    [InlineData("settings")]
    [InlineData("collection")]
    [InlineData("hidden collection")]
    [InlineData("new collection")]
    [InlineData("deleted collection")]
    [InlineData("collection made again")]
    public async Task Boot_ShouldLeaveTheSiteAsItWas_WhenAnEarlierBuildSavedOverAPersonsEdit(string item)
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            switch (item)
            {
                case "price":
                    await edits.PriceAsync(1, Second);
                    break;
                case "status":
                    await edits.SaveProductAsync(product => product["status"] = "draft", Second);
                    break;
                case "new product":
                    var copy = await edits.Client.DataAsync(HttpMethod.Post, $"/api/catalogue/products/{Second}/duplicate");
                    copy.GetProperty("document").Text("id").Should().Be("nimcha-v03");
                    await ActivateAsync(edits, "nimcha-v03");
                    break;
                case "settings":
                    await edits.SaveSettingsAsync(settings => settings["priceNote"] = "Unapproved");
                    break;
                case "collection":
                    await edits.SaveCollectionAsync("spring", "Unapproved", [First, Second], expectedRevision: 1);
                    break;
                case "hidden collection":
                    await edits.SaveCollectionAsync("spring", "Bahor", [First], isPublished: false, expectedRevision: 1);
                    break;
                case "new collection":
                    await edits.SaveCollectionAsync("summer", "Unapproved", [First]);
                    break;
                case "deleted collection":
                    await edits.Client.DataAsync(HttpMethod.Delete, "/api/catalogue/collections/spring?expectedRevision=1");
                    break;
                default:
                    // Two hosts side by side: the earlier one deletes what this one then makes again.
                    await edits.SaveCollectionAsync("spring", "Bahor", [First], expectedRevision: 1);
                    await edits.PriceAsync(250_000, Second);
                    await edits.Client.PublishProductsAsync();
                    await store.Earlier.DeleteCollectionAsync("spring");
                    await edits.SaveCollectionAsync("spring", "Old", [First]);
                    await edits.SaveCollectionAsync("spring", "Unapproved", [First], expectedRevision: 1);
                    break;
            }
        });
        await store.Earlier.SavePriceAsync(260_000);
        await (item switch
        {
            "price" or "status" => store.Earlier.SaveNoteAsync("Call the tailor", Second),
            "new product" => store.Earlier.SaveNoteAsync("Call the tailor", "nimcha-v03"),
            "settings" => store.Earlier.SaveSettingsAsync(settings => settings["contactLines"] = new JsonArray("Ring us")),
            "new collection" => store.Earlier.SaveCollectionAsync("summer", collection => collection["description"] = "New"),
            "deleted collection" => Task.CompletedTask,
            _ => store.Earlier.SaveCollectionAsync("spring", collection => collection["description"] = "New"),
        });

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be(Two);
        releases.GetArrayLength().Should().Be(item == "collection made again" ? 2 : 1);
    }

    [Theory]
    [InlineData("archived product")]
    [InlineData("product without approved copy")]
    [InlineData("hidden collection")]
    [InlineData("deleted collection")]
    public async Task Boot_ShouldTakeOffWhatAnEarlierBuildTookOff_WhenAPersonsSaveKeptItOnTheSite(string item)
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            await edits.SaveProductAsync(product => product["notes"] = "Ask about zips", Second);
            await edits.SaveCollectionAsync("spring", "Unapproved", [First, Second], expectedRevision: 1);
        });
        await store.Earlier.SavePriceAsync(260_000);
        await (item switch
        {
            "archived product" => store.Earlier.SaveStatusAsync("archived", Second),
            "product without approved copy" => store.Earlier.SaveProductAsync(DraftEveryLanguage, Second),
            "hidden collection" => store.Earlier.SaveCollectionAsync("spring", collection => collection["isPublished"] = false),
            _ => store.Earlier.DeleteCollectionAsync("spring"),
        });

        var (feed, releases) = await store.RestartAsync();
        var (again, _) = await store.RestartAsync();

        feed.Should().Be(item.Contains("product")
            ? $"{First} Vest 250000, spring Bahor [{First}], Ask us"
            : $"{First} Vest 250000, {Second} Vest 250000, Ask us");
        again.Should().Be(feed);
        releases.GetArrayLength().Should().Be(2);
        releases[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue();
        releases[0].Text("note").Should().StartWith("Release after a rollback");

        static void DraftEveryLanguage(JsonNode product)
        {
            var copy = product["locales"]!;
            foreach (var locale in new[] { copy["uz"], copy["ru"], copy["en"], copy["additional"]!["fr"] })
            {
                locale!["status"] = "draft";
            }
        }
    }

    [Theory]
    [InlineData("new price", $"{Second} Vest 310, ")]
    [InlineData("older price", $"{Second} Vest 1, ")]
    [InlineData("draft copy", $"{Second} Held 300, ")]
    [InlineData("draft price, then archived", "")]
    public async Task Boot_ShouldShowAllThatAnEarlierBuildShowed_WhenAnOwnerHadPublishedEverySaveBefore(string what, string shown)
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            await edits.PriceAsync(1, Second);
            await edits.SaveProductAsync(
                product =>
                {
                    product["pricing"]!["tiers"] = CatalogueEdits.Bands(300);
                    product["pricing"]!["status"] = what.StartsWith("draft price") ? "draft" : "confirmed";
                    product["locales"]!["en"]!["name"] = what == "draft copy" ? "Held" : "Vest";
                    product["locales"]!["en"]!["status"] = what == "draft copy" ? "draft" : "approved";
                },
                Second);
            await edits.Client.PublishProductsAsync(allowRemovals: true);
        });
        switch (what)
        {
            case "new price":
                await store.Earlier.SavePriceAsync(310, Second);
                break;
            case "older price":
                await store.Earlier.RestoreAsync(2, Second);
                break;
            case "draft copy":
                await store.Earlier.SaveProductAsync(product => product["locales"]!["en"]!["status"] = "approved", Second);
                break;
            default:
                await store.Earlier.SaveProductAsync(product => product["pricing"]!["status"] = "confirmed", Second);
                await store.Earlier.SaveStatusAsync("archived", Second);
                break;
        }

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be($"{First} Vest 250000, {shown}spring Bahor [{First}], Ask us");
        releases.GetArrayLength().Should().Be(3);
        releases[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue();
    }

    [Fact]
    public async Task Boot_ShouldKeepWhatAnOwnerPutBack_WhateverAnEarlierBuildSavedSince()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            await edits.PriceAsync(300, Second);
            var older = await edits.Client.PublishProductsAsync();
            await edits.PriceAsync(7, Second);
            await edits.SaveSettingsAsync(settings => settings["priceNote"] = "Wrong note");
            await edits.SaveCollectionAsync("spring", "Wrong name", [First], expectedRevision: 1);
            await edits.SaveCollectionAsync("wrong", "Wrong", [First]);
            await edits.Client.PublishProductsAsync();
            await PutBackAsync(edits.Client, older.Text("id")!);
        });

        await store.Earlier.SaveNoteAsync("Call the tailor");
        var (noted, _) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(260_000);
        await store.Earlier.SaveSettingsAsync(settings => settings["contactLines"] = new JsonArray("Ring us"));
        await store.Earlier.SaveCollectionAsync("spring", collection => collection["description"] = "New");
        var (saved, releases) = await store.RestartAsync();
        await store.Earlier.DeleteCollectionAsync("spring");
        var (deleted, made) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(8, Second);
        var (last, _) = await store.RestartAsync();

        noted.Should().Be($"{First} Vest 250000, {Second} Vest 300, spring Bahor [{First}], Ask us");
        saved.Should().Be(noted);
        releases.GetArrayLength().Should().Be(4, "the boots had nothing to add");
        deleted.Should().Be($"{First} Vest 250000, {Second} Vest 300, Ask us", "the earlier build took the collection off later");
        made[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue();
        last.Should().Be(deleted, "a release the host made keeps what the owner put back too");
    }

    [Fact]
    public async Task Boot_ShouldKeepShowingWhatAnOwnerPutBack_WhenAnEarlierBuildHadTakenItOff()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SaveStatusAsync("archived", Second);
        await store.Earlier.DeleteCollectionAsync("spring");
        var (before, releases) = await store.RestartAsync();
        await store.OnHostAsync(edits => PutBackAsync(edits.Client, releases[1].Text("id")!));
        var (restarted, _) = await store.RestartAsync();
        await store.Earlier.SaveNoteAsync("Call the tailor", Second);
        await store.Earlier.SaveStatusAsync("draft");

        var (feed, _) = await store.RestartAsync();

        before.Should().Be($"{First} Vest 250000, Ask us");
        restarted.Should().Be(Two);
        feed.Should().Be($"{Second} Vest 250000, spring Bahor [], Ask us", "only the first product was taken off since");
    }

    // Release 1 shows both products, the collection and the note, all from the earlier build.
    private static async Task<RestartedStore> UpgradedWithTwoProductsAsync()
    {
        var store = await RestartedStore.CreateFromEarlierBuildAsync();
        await store.Earlier.CopyProductAsync(Second);
        await store.OnHostAsync(_ => Task.CompletedTask);
        return store;
    }

    private static Task ActivateAsync(CatalogueEdits edits, string id)
    {
        return edits.SaveProductAsync(
            product =>
            {
                product["status"] = "active";
                product["locales"]!["en"]!["status"] = "approved";
            },
            id);
    }

    private static async Task CreateActiveProductAsync(HttpClient editor)
    {
        var created = await editor.DataAsync(HttpMethod.Post, "/api/catalogue/products", new { garmentType = "nimcha" });
        var id = created.GetProperty("document").Text("id")!;
        using var form = new MultipartFormDataContent { { new StringContent("cutout"), "role" } };
        var image = new ByteArrayContent(CatalogueHarness.Png(81));
        image.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(image, "file", "front.png");
        using var uploaded = await editor.PostAsync($"/api/catalogue/products/{id}/media", form);
        uploaded.EnsureSuccessStatusCode();
        await new CatalogueEdits(editor).SaveProductAsync(product => product["locales"]!["en"]!["name"] = "Vest", id);
        await ActivateAsync(new CatalogueEdits(editor), id);
    }

    private static async Task PutBackAsync(HttpClient owner, string id)
    {
        var changes = await owner.DataAsync($"{Releases}/{id}/changes");
        await owner.DataAsync(
            HttpMethod.Post,
            $"{Releases}/{id}/activate",
            new { fingerprint = changes.Text("fingerprint"), note = "Wrong prices", allowRemovals = true });
    }
}
