using System.Net;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>A deleted collection is remembered with who deleted it.</summary>
public sealed class DeletedCollectionTests : IAsyncDisposable
{
    private const string Collections = "/api/catalogue/collections";
    private const string Deleted = "/api/catalogue/deleted-collections";

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public async ValueTask DisposeAsync()
    {
        await host.DisposeAsync();
    }

    [Fact]
    public async Task Delete_ShouldKeepWhatWasDeletedAndByWhom_EachTimeTheIdIsUsed()
    {
        using var editor = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Editor);
        using var owner = CatalogueSignIn.CreateClient(host.Factory, CatalogueSignIn.Owner);
        var before = DateTimeOffset.UtcNow.AddSeconds(-1);
        await new CatalogueEdits(owner).SaveCollectionAsync("spring", "Bahor", []);
        await owner.ProblemAsync(HttpStatusCode.Conflict, HttpMethod.Delete, $"{Collections}/spring?expectedRevision=2");
        await editor.DataAsync(HttpMethod.Delete, $"{Collections}/spring?expectedRevision=1");
        await new CatalogueEdits(editor).SaveCollectionAsync("spring", "Yoz", []);
        await owner.DataAsync(HttpMethod.Delete, $"{Collections}/spring?expectedRevision=1");

        var deleted = await editor.DataAsync(Deleted);

        deleted.GetArrayLength().Should().Be(2);
        deleted.EnumerateArray().Select(item => item.GetProperty("deletedBy").Text("subject"))
            .Should().Equal(CatalogueSignIn.Owner, CatalogueSignIn.Editor);
        deleted.EnumerateArray().Select(item => item.GetProperty("names").Text("uz")).Should().Equal("Yoz", "Bahor");
        deleted.EnumerateArray().Select(item => item.Text("collectionId")).Should().Equal("spring", "spring");
        deleted.EnumerateArray().Select(item => item.Text("id")).Should().OnlyHaveUniqueItems();
        deleted[1].Text("revision").Should().Be("1");
        deleted[1].GetProperty("deletedAtUtc").GetDateTimeOffset().Should().BeAfter(before);
        (await editor.DataAsync(Collections)).GetArrayLength().Should().Be(0);
    }

    [Theory]
    [InlineData(CatalogueSignIn.Viewer, HttpStatusCode.OK)]
    [InlineData(CatalogueSignIn.Outsider, HttpStatusCode.Forbidden)]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    public async Task DeletedCollections_ShouldBeReadByMembersOnly_WhoeverAsks(string? person, HttpStatusCode status)
    {
        using var client = CatalogueSignIn.CreateClient(host.Factory, person);

        using var answer = await client.GetAsync(Deleted);

        answer.StatusCode.Should().Be(status);
    }
}
