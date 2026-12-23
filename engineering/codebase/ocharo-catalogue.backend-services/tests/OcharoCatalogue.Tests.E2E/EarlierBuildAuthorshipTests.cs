using System.Text.Json;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A row saved by a build that names nobody shows no person, never the one who saved it before.</summary>
public sealed class EarlierBuildAuthorshipTests : IAsyncLifetime
{
    private const string Collection = "/api/catalogue/collections/spring";
    private const string Settings = "/api/catalogue/settings";

    private CatalogueHost host = null!;
    private EarlierBuild earlier = null!;
    private HttpClient editor = null!;

    public async Task InitializeAsync()
    {
        var database = await CatalogueTestDatabase.CreateAsync();
        host = CatalogueHost.Create(new Dictionary<string, string?> { [CatalogueTestDatabase.ConnectionKey] = database });
        earlier = new EarlierBuild(database);
        editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
    }

    public async Task DisposeAsync()
    {
        editor.Dispose();
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Collection_ShouldNameNobody_UntilThisBuildSavesItAgain()
    {
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await new CatalogueEdits(editor).SaveCollectionAsync("spring", "Bahor", []);

        await earlier.RenameCollectionAsync("spring", "Yoz");
        var between = await editor.DataAsync(Collection);
        var listed = (await editor.DataAsync("/api/catalogue/collections"))[0];
        await new CatalogueEdits(owner).SaveCollectionAsync("spring", "Kuz", [], expectedRevision: 2);

        between.Text("revision").Should().Be("2");
        between.Text("savedBy").Should().BeNull();
        listed.Text("savedBy").Should().BeNull();
        SavedBy(await editor.DataAsync(Collection)).Should().Be(CatalogueSignIn.Owner);
    }

    [Fact]
    public async Task Settings_ShouldNameNobody_UntilThisBuildSavesThemAgain()
    {
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        await new CatalogueEdits(editor).SaveSettingsAsync(settings => settings["priceNote"] = "Ask us");

        await earlier.SavePriceNoteAsync("Ring us");
        var between = await editor.DataAsync(Settings);
        await new CatalogueEdits(owner).SaveSettingsAsync(settings => settings["priceNote"] = "Ask");

        between.Text("revision").Should().Be("2");
        between.Text("savedBy").Should().BeNull();
        SavedBy(await editor.DataAsync(Settings)).Should().Be(CatalogueSignIn.Owner);
    }

    private static string? SavedBy(JsonElement item)
    {
        return item.GetProperty("savedBy").Text("subject");
    }
}
