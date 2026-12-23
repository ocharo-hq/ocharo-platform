using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A boot shows the public nothing that a person saved and no owner approved.</summary>
public sealed class SystemReleaseApprovalTests
{
    private const string First = ReleaseSeeder.ProductId;
    private const string Second = "nimcha-v02";
    private const string Upgraded = $"{First} Vest 250000, spring Bahor [{First}], Ask us";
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
    public async Task Boot_ShouldKeepAPersonsPriceBack_WhenAnEarlierBuildSavedAnotherProduct()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SaveNoteAsync("Call the tailor");
        await store.OnHostAsync(edits => edits.PriceAsync(1, Second), CatalogueSignIn.Editor);

        var (feed, releases) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(260_000);
        var (later, after) = await store.RestartAsync();

        feed.Should().StartWith($"{First} Vest 250000, {Second} Vest 250000,");
        releases.GetArrayLength().Should().Be(1, "a private note changes nothing in public");
        later.Should().StartWith($"{First} Vest 260000, {Second} Vest 250000,");
        after.GetArrayLength().Should().Be(2);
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
        var kept = $"{Second} Vest 300, spring Bahor [{First}], Ask us";

        await store.Earlier.SaveNoteAsync("Call the tailor");
        var (noted, releases) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(260_000);
        await store.Earlier.SaveNoteAsync("Call the tailor", Second);
        await store.Earlier.SaveSettingsAsync(settings => settings["contactLines"] = new JsonArray("Ring us"));
        await store.Earlier.SaveCollectionAsync("spring", collection => collection["description"] = "New");
        await store.Earlier.SaveCollectionAsync("wrong", collection => collection["description"] = "New");
        var (priced, made) = await store.RestartAsync();
        await store.Earlier.SavePriceAsync(8, Second);
        await store.Earlier.DeleteCollectionAsync("spring");
        var (last, _) = await store.RestartAsync();

        noted.Should().Be($"{First} Vest 250000, {kept}");
        releases.GetArrayLength().Should().Be(4, "the deploy after a rollback has nothing to add");
        priced.Should().Be($"{First} Vest 260000, {kept}");
        made[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue();
        last.Should().Be($"{First} Vest 260000, {kept}", "a release the host made keeps what the owner put back too");
    }

    [Fact]
    public async Task Boot_ShouldKeepAnEarlierBuildsSaveOffTheSite_WhenAnOwnerPutBackTheReleaseBeforeIt()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SavePriceAsync(9);
        await store.Earlier.CopyProductAsync("nimcha-v03");
        await store.Earlier.CreateCollectionAsync("summer", "Yoz", First);
        await store.OnHostAsync(async edits =>
        {
            var releases = await edits.Client.ReleasesAsync();
            releases.GetArrayLength().Should().Be(2);
            await PutBackAsync(edits.Client, releases[1].Text("id")!);
        });
        await store.Earlier.SaveNoteAsync("Call the tailor");
        await store.Earlier.SaveNoteAsync("Call the tailor", "nimcha-v03");
        await store.Earlier.RenameCollectionAsync("summer", "Kuz");

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be($"{First} Vest 250000, {Second} Vest 250000, spring Bahor [{First}], Ask us");
        releases.GetArrayLength().Should().Be(3);
    }

    [Fact]
    public async Task Boot_ShouldKeepTheOrderAnOwnerPutBack_AndStillTakeWhatNobodyDecided()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SaveProductAsync(product => product["sortOrder"] = 9);
        var (moved, releases) = await store.RestartAsync();
        await store.OnHostAsync(edits => PutBackAsync(edits.Client, releases[1].Text("id")!));
        var (kept, _) = await store.RestartAsync();
        await store.Earlier.SavePriceNoteAsync("Ring us");
        var (last, _) = await store.RestartAsync();

        moved.Should().StartWith($"{Second} Vest 250000, {First} Vest 250000,");
        kept.Should().StartWith($"{First} Vest 250000, {Second} Vest 250000,").And.EndWith("Ask us");
        last.Should().StartWith($"{First} Vest 250000, {Second} Vest 250000,").And.EndWith("Ring us");
    }

    [Fact]
    public async Task Boot_ShouldTakeAnEarlierBuildsSave_WhenAnOwnerPutBackOnlyAnotherProduct()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.SaveNoteAsync("Call the tailor");
        await store.Earlier.SavePriceAsync(9, Second);
        var (_, releases) = await store.RestartAsync();
        await store.OnHostAsync(edits => PutBackAsync(edits.Client, releases[1].Text("id")!));

        await store.Earlier.SaveStatusAsync("draft");
        var (feed, _) = await store.RestartAsync();

        feed.Should().Be($"{Second} Vest 250000, spring Bahor [], Ask us", "the owner decided nothing about the first product");
    }

    [Theory]
    [InlineData("price")]
    [InlineData("status")]
    [InlineData("new product")]
    [InlineData("settings")]
    [InlineData("collection")]
    [InlineData("new collection")]
    [InlineData("deleted collection")]
    [InlineData("collection made again")]
    public async Task Boot_ShouldLeaveAnItemAsItWas_WhenAnEarlierBuildSavedOverAPersonsEdit(string item)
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

        feed.Should().Be($"{First} Vest 260000, {Second} Vest 250000, spring Bahor [{First}], Ask us");
        releases[0].GetProperty("isMadeBySystem").GetBoolean().Should().BeTrue("the other product was saved by nobody else");
    }

    [Fact]
    public async Task Boot_ShouldShowAnEarlierBuildsSave_WhenAnOwnerPublishedThePersonsBeforeIt()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            await edits.PriceAsync(300, Second);
            await edits.Client.PublishProductsAsync();
        });
        await store.Earlier.SavePriceAsync(310, Second);

        var (feed, releases) = await store.RestartAsync();

        feed.Should().StartWith($"{First} Vest 250000, {Second} Vest 310,");
        releases.GetArrayLength().Should().Be(3);
        releases[0].Text("note").Should().StartWith("Release after a rollback");
    }

    [Theory]
    [InlineData("draft copy")]
    [InlineData("draft price")]
    [InlineData("hidden image")]
    [InlineData("older revision")]
    public async Task Boot_ShouldKeepAPersonsWorkBack_WhenAnEarlierBuildLetItOut(string what)
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(async edits =>
        {
            await edits.SaveProductAsync(
                product =>
                {
                    switch (what)
                    {
                        case "draft copy":
                            product["locales"]!["en"] = new JsonObject { ["status"] = "draft", ["name"] = "Unapproved" };
                            break;
                        case "draft price":
                            product["pricing"]!["status"] = "draft";
                            product["pricing"]!["tiers"] = CatalogueEdits.Bands(1);
                            break;
                        case "hidden image":
                            product["media"]![1]!["isActive"] = false;
                            break;
                        default:
                            product["pricing"]!["tiers"] = CatalogueEdits.Bands(1);
                            break;
                    }
                },
                Second);
            if (what == "older revision")
            {
                await edits.PriceAsync(300, Second);
            }

            await edits.Client.PublishProductsAsync(allowRemovals: true);
        });
        var (before, _) = await store.RestartAsync();
        await (what switch
        {
            "draft copy" => store.Earlier.SaveProductAsync(product => product["locales"]!["en"]!["status"] = "approved", Second),
            "draft price" => store.Earlier.SaveProductAsync(product => product["pricing"]!["status"] = "confirmed", Second),
            "hidden image" => store.Earlier.SaveProductAsync(product => product["media"]![1]!["isActive"] = true, Second),
            _ => store.Earlier.RestoreAsync(2, Second),
        });

        var (feed, releases) = await store.RestartAsync();

        feed.Should().Be(before);
        releases.GetArrayLength().Should().Be(2, "the owner approved the product without it");
    }

    [Fact]
    public async Task Boot_ShouldLeaveAProductOutOfACollection_WhenAPersonListedItWhileItWasHidden()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.Earlier.CopyProductAsync("nimcha-v03", product => product["status"] = "draft");
        await store.OnHostAsync(async edits =>
        {
            await edits.SaveCollectionAsync("spring", "Bahor", [First, "nimcha-v03"], expectedRevision: 1);
            await edits.PriceAsync(300);
            await edits.Client.PublishProductsAsync();
        });
        await store.Earlier.SaveStatusAsync("active", "nimcha-v03");
        await store.Earlier.RenameCollectionAsync("spring", "Yoz");

        var (feed, _) = await store.RestartAsync();
        await store.Earlier.RenameCollectionAsync("spring", "Kuz");
        var (later, _) = await store.RestartAsync();

        feed.Should().Contain("nimcha-v03 Vest").And.Contain($"spring Yoz [{First}]");
        later.Should().Contain($"spring Kuz [{First}]");
    }

    [Fact]
    public async Task FirstRelease_ShouldShowOnlyWhatNobodySaved_WhenPeopleWorkedBeforeIt()
    {
        using var store = await RestartedStore.CreateFromEarlierBuildAsync();
        await store.Earlier.SaveStatusAsync("draft");
        await store.OnHostAsync(async edits =>
        {
            await edits.SaveSettingsAsync(settings => settings["priceNote"] = "Unapproved");
            await edits.SaveCollectionAsync("summer", "Unapproved", [First]);
            await ActivateAsync(edits, First);
        });
        var (before, _) = await store.RestartAsync();
        await store.Earlier.CopyProductAsync(Second);

        var (feed, releases) = await store.RestartAsync();

        before.Should().Be("503");
        feed.Should().StartWith($"{Second} Vest 250000, spring Bahor []").And.NotContain("Unapproved");
        releases.GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Boot_ShouldKeepTheGarmentTypeOfWhatItShows_WhenAnEarlierBuildTookItOutOfTheSettings()
    {
        using var store = await UpgradedWithTwoProductsAsync();
        await store.OnHostAsync(edits => edits.SaveProductAsync(product => product["garmentType"] = "baska", Second));
        await store.Earlier.SaveProductAsync(product => product["garmentType"] = "korset");
        await store.Earlier.SaveSettingsAsync(settings => RemoveGarment(settings, "nimcha"));
        await using var host = store.Boot();
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);

        var feed = JsonSerializer.Deserialize<JsonElement>(await visitor.GetStringAsync("/api/public/catalogue?locale=uz"));

        feed.GetProperty("products").EnumerateArray().Select(product => product.Text("garmentName"))
            .Should().BeEquivalentTo("Korset", "Nimcha");
        feed.GetProperty("garmentTypes").EnumerateArray().Select(garment => garment.Text("key"))
            .Should().Contain(["nimcha", "korset"]);
    }

    // Release 1 shows both products, the collection and the note, all from the earlier build.
    private static async Task<RestartedStore> UpgradedWithTwoProductsAsync()
    {
        var store = await RestartedStore.CreateFromEarlierBuildAsync();
        await store.Earlier.SaveProductAsync(AddHiddenImage);
        await store.Earlier.CopyProductAsync(Second);
        await store.OnHostAsync(_ => Task.CompletedTask);
        return store;

        static void AddHiddenImage(JsonNode product)
        {
            var image = product["media"]![0]!.DeepClone();
            image["id"] = "photo-1";
            image["alt"] = "Back";
            product["media"]!.AsArray().Add(image);
        }
    }

    private static void RemoveGarment(JsonNode settings, string key)
    {
        var types = settings["garmentTypes"]!.AsArray();
        types.Remove(types.Single(type => type!["key"]!.GetValue<string>() == key));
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
