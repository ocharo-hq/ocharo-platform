using Microsoft.EntityFrameworkCore;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>Which product releases keep what they show: the newest 20, and all of the last 90 days.</summary>
public sealed class ProductReleaseRetentionTests
{
    private const string Image = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Sweep_ShouldKeepTheNewestTwentyAndTheLastNinetyDays_WhateverTheOther()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await PublishAsync(harness, 3);
        harness.Clock.Advance(TimeSpan.FromDays(50));
        await PublishAsync(harness, 21);

        harness.Clock.Advance(TimeSpan.FromDays(39));
        await SweepAsync(harness);
        var young = await KeptAsync(harness);
        harness.Clock.Advance(TimeSpan.FromDays(2));
        await SweepAsync(harness);
        var middle = await KeptAsync(harness);
        harness.Clock.Advance(TimeSpan.FromDays(1000));
        await SweepAsync(harness);
        await SweepAsync(harness);
        var old = await KeptAsync(harness);

        young.Should().Equal(Enumerable.Range(1, 24), "none is 90 days old");
        middle.Should().Equal(Enumerable.Range(4, 21), "1 to 3 are, and 21 newer ones stand before them");
        old.Should().Equal(Enumerable.Range(5, 20), "all are, and the newest 20 stay whatever their age");
    }

    [Fact]
    public async Task Sweep_ShouldLeaveTheRowAndFreeTheImages_WhenItDeletesWhatAReleaseShows()
    {
        await using var harness = await CatalogueHarness.CreateAsync(settings: new Dictionary<string, string?>
        {
            ["ProductReleases:KeptSnapshotCount"] = "1",
            ["ProductReleases:SnapshotRetention"] = "1.00:00:00",
        });
        await PublishAsync(harness, 2);
        var before = await harness.ProductReleases.GetAllAsync();
        harness.Clock.Advance(TimeSpan.FromDays(2));

        await SweepAsync(harness);

        var after = await harness.ProductReleases.GetAllAsync();
        after.Should().Equal(before[0], before[1] with { HasSnapshot = false });
        (await harness.ProductReleases.GetAsync(before[1].Id)).Snapshot.Should().BeNull();
        (await harness.ProductReleases.GetAsync(before[0].Id)).Snapshot.Should().NotBeNull();
        (await harness.Get<OcharoCatalogueDbContext>().ProductReleaseImages.Select(image => image.ReleaseId).ToArrayAsync())
            .Should().Equal(before[0].Id);
        (await harness.Feed.BuildAsync("uz", Ct)).Release.Id.Should().Be(before[0].Id);
    }

    private static Task SweepAsync(CatalogueHarness harness)
    {
        return harness.Get<ProductReleaseRetentionService>().SweepAsync(Ct);
    }

    private static async Task<int[]> KeptAsync(CatalogueHarness harness)
    {
        return (await harness.ProductReleases.GetAllAsync())
            .Where(release => release.HasSnapshot)
            .Select(release => release.Revision)
            .Order()
            .ToArray();
    }

    private static async Task PublishAsync(CatalogueHarness harness, int count)
    {
        var media = new MediaBlobRecord { Sha256 = Image, ContentType = "image/png", ByteLength = 1, BlobPath = "a", StoredAt = harness.Clock.GetUtcNow() };
        await harness.Get<ICatalogueRepository>().AddMediaIfAbsentAsync(media, Ct);
        var released = new ReleasedProduct("nimcha-v01", "nimcha", "v01", ProductFixtures.Ready().Locales, [], null,
            [new ReleasedImage("cutout", Image, null, null, null, "product")], [], 1, harness.Clock.GetUtcNow(), "in-stock", []);
        var draft = new ProductReleaseDraft(
            new ProductReleaseSnapshot("Ocharo", "UZS", null, CatalogueSettings.Default().GarmentTypes, [], [released]),
            new ProductReleaseSources(new Dictionary<string, int>(), new Dictionary<string, DateTimeOffset>(), 0));
        for (var made = 0; made < count; made++)
        {
            var releases = harness.Get<IProductReleaseRepository>();
            await releases.PublishAsync(draft, "Reviewed", (await releases.FindLatestAsync(Ct))?.Id, null, harness.Clock.GetUtcNow(), Ct);
        }
    }
}
