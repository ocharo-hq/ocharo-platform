using System.Text.Json;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The JSON backup holds every current document, and names the files it cannot hold.</summary>
public sealed class JsonExportTests
{
    [Fact]
    public async Task Bundle_ShouldHoldDesignsReleasesAndMedia_WhenAnEditionIsPublished()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var (designId, releaseId, _) = await PublishedEditionFixture.PublishAsync(harness);

        var bundle = JsonDocument.Parse(await harness.Exports.JsonBundleAsync(CancellationToken.None)).RootElement;
        var product = bundle.GetProperty("products").EnumerateArray().Should().ContainSingle().Subject.GetProperty("document");
        var design = bundle.GetProperty("designs").EnumerateArray().Should().ContainSingle().Subject;
        var release = bundle.GetProperty("releases").EnumerateArray().Should().ContainSingle().Subject;
        var media = bundle.GetProperty("media").EnumerateArray().Should().ContainSingle().Subject;

        design.GetProperty("id").GetGuid().Should().Be(designId);
        design.GetProperty("slug").GetString().Should().Be(PublishedEditionFixture.Slug);
        design.GetProperty("document").GetProperty("catalogue").GetProperty("description").GetString().Should().Be("Wave 1 check");
        release.GetProperty("id").GetGuid().Should().Be(releaseId);
        release.GetProperty("isCurrent").GetBoolean().Should().BeTrue();
        release.GetProperty("productIds")[0].GetString().Should().Be(PublishedEditionFixture.ProductId);
        release.GetProperty("document").ValueKind.Should().Be(JsonValueKind.Object);
        media.GetProperty("sha256").GetString().Should().Be(product.GetProperty("media")[0].GetProperty("sha256").GetString());
        media.GetProperty("byteLength").GetInt64().Should().BePositive();
        bundle.GetProperty("collections").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public async Task Bundle_ShouldKeepArchivedDesignsApart_WhenOneIsArchived()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var (designId, _, _) = await PublishedEditionFixture.PublishAsync(harness);
        await harness.Designs.ArchiveAsync(designId, 1, CancellationToken.None);

        var bundle = JsonDocument.Parse(await harness.Exports.JsonBundleAsync(CancellationToken.None)).RootElement;

        bundle.GetProperty("designs")[0].GetProperty("isArchived").GetBoolean().Should().BeTrue();
        bundle.GetProperty("releases")[0].GetProperty("isCurrent").GetBoolean().Should().BeFalse();
    }
}
