using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>An owner reviews and publishes the edition an editor prepared, without preparing it again.</summary>
public sealed class EditionReviewTests : IAsyncLifetime
{
    private const string Designs = "/api/catalogue/designs";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private HttpClient editor = null!;
    private HttpClient owner = null!;
    private CatalogueEdits edits = null!;

    public async Task InitializeAsync()
    {
        await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        edits = new CatalogueEdits(editor);
    }

    public async Task DisposeAsync()
    {
        editor.Dispose();
        owner.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Release_ShouldBeReadAndPublishedByAnOwner_WhenAnEditorPreparedIt()
    {
        var design = await SaveAsync();
        var prepared = await editor.PrepareReleaseAsync(design);
        var release = $"{design}/releases/{prepared.Text("id")}";

        var waiting = (await owner.DataAsync($"{design}/releases"))[0];
        var detail = await owner.DataAsync(release);
        await owner.DataAsync(HttpMethod.Post, $"{release}/publish", new { expectedRevision = detail.GetProperty("designRevision").GetInt32() });
        var published = (await owner.DataAsync($"{design}/releases"))[0];

        waiting.GetProperty("preparedBy").Text("name").Should().Be("editor");
        State(waiting).Should().Be("current False, outdated False");
        detail.GetRawText().Should().Be(prepared.GetRawText());
        detail.GetProperty("products")[0].Text("id").Should().Be(ReleaseSeeder.ProductId);
        published.GetProperty("publishedBy").Text("name").Should().Be("owner");
        State(published).Should().Be("current True, outdated False");
    }

    [Theory]
    [InlineData("catalogue.pdf", "application/pdf")]
    [InlineData("page-cover.png", "image/png")]
    [InlineData("page-cover.png/preview", "image/webp")]
    public async Task ReleaseFile_ShouldBeReadByMembersOnly_BeforeItIsPublished(string asset, string contentType)
    {
        var design = await SaveAsync();
        var prepared = await editor.PrepareReleaseAsync(design);
        var path = $"{design}/releases/{prepared.Text("id")}/assets/{asset}";
        using var visitor = CatalogueSignIn.CreateClient(host.Factory, null);
        using var outsider = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Outsider);
        using var viewer = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Viewer);

        using var file = await viewer.GetAsync(path);
        using var head = await viewer.SendAsync(new HttpRequestMessage(HttpMethod.Head, path));
        using var part = new HttpRequestMessage(HttpMethod.Get, path) { Headers = { Range = new(0, 9) } };
        using var beginning = await viewer.SendAsync(part);
        using var anonymous = await visitor.GetAsync(path);
        using var foreign = await outsider.GetAsync(path);
        using var publicFile = await visitor.GetAsync(
            $"/api/public/catalogue/editions/spring/assets/{asset}?locale=en&release={prepared.Text("id")}");

        file.StatusCode.Should().Be(HttpStatusCode.OK);
        file.Content.Headers.ContentType!.MediaType.Should().Be(contentType);
        file.Headers.CacheControl!.NoStore.Should().BeTrue();
        head.Content.Headers.ContentLength.Should().Be((await file.Content.ReadAsByteArrayAsync()).Length);
        beginning.StatusCode.Should().Be(HttpStatusCode.PartialContent);
        (await beginning.Content.ReadAsByteArrayAsync()).Should().HaveCount(10);
        anonymous.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        foreign.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        publicFile.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Release_ShouldNotBeFound_UnderAnotherDesign()
    {
        var design = await SaveAsync();
        var prepared = await editor.PrepareReleaseAsync(design);
        var other = await SaveAsync("autumn");

        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{other}/releases/{prepared.Text("id")}");
        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{other}/releases/{prepared.Text("id")}/assets/catalogue.pdf");
        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{design}/releases/{prepared.Text("id")}/assets/notes.pdf");
        await owner.ProblemAsync(HttpStatusCode.NotFound, HttpMethod.Get, $"{design}/releases/{prepared.Text("id")}/assets/catalogue.pdf/preview");
    }

    [Theory]
    [InlineData("design")]
    [InlineData("product")]
    [InlineData("settings")]
    public async Task Release_ShouldSayItIsOutdated_WhenWhatItWasMadeFromChanged(string changed)
    {
        var design = await SaveAsync();
        var release = $"{design}/releases/{(await editor.PrepareReleaseAsync(design)).Text("id")}";
        await owner.DataAsync(HttpMethod.Post, $"{release}/publish", new { expectedRevision = 1 });
        var body = new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(), expectedRevision = 1 };
        await (changed switch
        {
            "design" => editor.DataAsync(HttpMethod.Put, design, body),
            "product" => edits.SaveProductAsync(product => product["notes"] = "Checked"),
            _ => edits.SaveSettingsAsync(settings => settings["priceNote"] = "Ask us"),
        });

        var row = (await owner.DataAsync($"{design}/releases"))[0];
        var problem = await owner.ProblemAsync(
            HttpStatusCode.Conflict,
            HttpMethod.Post,
            $"{release}/publish",
            new { expectedRevision = changed == "design" ? 2 : 1 });

        State(row).Should().Be("current True, outdated True", "the site still shows it");
        problem.Text("reason").Should().Be("release_outdated");
    }

    [Fact]
    public async Task Release_ShouldBeCurrentInItsOwnLanguage_WhenTheDesignPublishedInTwo()
    {
        var design = await SaveAsync();
        var english = (await editor.PrepareReleaseAsync(design)).Text("id");
        await owner.DataAsync(HttpMethod.Post, $"{design}/releases/{english}/publish", new { expectedRevision = 1 });
        await editor.DataAsync(HttpMethod.Put, design, new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(locale: "ru"), expectedRevision = 1 });
        var russian = (await editor.PrepareReleaseAsync(design, 2)).Text("id");
        await owner.DataAsync(HttpMethod.Post, $"{design}/releases/{russian}/publish", new { expectedRevision = 2 });
        var newer = (await editor.PrepareReleaseAsync(design, 2)).Text("id");
        await owner.DataAsync(HttpMethod.Post, $"{design}/releases/{newer}/publish", new { expectedRevision = 2 });

        var rows = await owner.DataAsync($"{design}/releases");

        rows.EnumerateArray().Select(row => $"{row.Text("locale")} {State(row)}").Should().Equal(
            "ru current True, outdated False",
            "ru current False, outdated False",
            "en current True, outdated True");
        rows.EnumerateArray().Select(row => row.Text("id")).Should().Equal(newer, russian, english);
    }

    [Theory]
    [InlineData("not_active")]
    [InlineData("language_not_approved")]
    [InlineData("no_active_image")]
    [InlineData("open_question")]
    public async Task Preparation_ShouldSayWhyAProductIsLeftOut_WhenItIsNotReady(string reason)
    {
        await edits.SaveProductAsync(product =>
        {
            switch (reason)
            {
                case "not_active":
                    product["status"] = "draft";
                    break;
                case "language_not_approved":
                    product["locales"]!["en"]!["status"] = "draft";
                    break;
                case "no_active_image":
                    product["status"] = "draft";
                    product["media"] = new JsonArray();
                    break;
                default:
                    product["issues"] = new JsonArray(new JsonObject
                    {
                        ["id"] = "one", ["field"] = "fabric", ["status"] = "open", ["question"] = "Silk?",
                    });
                    break;
            }
        });
        var design = await SaveAsync();

        var preparation = await editor.DataAsync($"{design}/preparation");
        var prepared = await editor.PrepareReleaseAsync(design);
        var row = (await owner.DataAsync($"{design}/releases"))[0];

        // A product without an image cannot be active, so its status is what keeps it out.
        var expected = $"{ReleaseSeeder.ProductId} {(reason == "no_active_image" ? "not_active" : reason)}";
        preparation.GetProperty("excludedProductIds")[0].GetString().Should().Be(ReleaseSeeder.ProductId);
        Excluded(preparation).Should().Equal(expected);
        Excluded(prepared).Should().Equal(expected);
        Excluded(row).Should().Equal(expected);
        row.GetProperty("isOutdated").GetBoolean().Should().BeFalse();
    }

    private static string[] Excluded(JsonElement item)
    {
        return item.GetProperty("excludedProducts").EnumerateArray()
            .Select(product => $"{product.Text("id")} {product.Text("reason")}")
            .ToArray();
    }

    private static string State(JsonElement release)
    {
        return $"current {release.GetProperty("isCurrent").GetBoolean()}, outdated {release.GetProperty("isOutdated").GetBoolean()}";
    }

    private async Task<string> SaveAsync(string slug = "spring")
    {
        var body = new { title = "Spring", snapshot = ReleaseSeeder.Snapshot(slug) };
        return $"{Designs}/{(await editor.DataAsync(HttpMethod.Post, Designs, body)).Text("id")}";
    }
}
