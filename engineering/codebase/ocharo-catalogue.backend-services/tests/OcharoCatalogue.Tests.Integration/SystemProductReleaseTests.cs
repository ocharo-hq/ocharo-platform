using Microsoft.EntityFrameworkCore;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.ProductReleases.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Mappers;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>The release a boot makes: once, whole or not at all, and never an empty one.</summary>
public sealed class SystemProductReleaseTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Ensure_ShouldMakeOneRelease_WhenSeveralHostsBootAtOnceAndAgain()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());

        await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => EnsureAsync(harness))));
        var first = await harness.ProductReleases.GetAllAsync();
        await EnsureAsync(harness);

        first.Should().ContainSingle().Which.Revision.Should().Be(1);
        first[0].PublishedBy.Should().BeNull();
        first[0].ProductCount.Should().Be(1);
        (await harness.ProductReleases.GetAllAsync()).Should().BeEquivalentTo(first);
    }

    [Fact]
    public async Task Ensure_ShouldLeaveNothingAndSucceedLater_WhenItIsStoppedInTheMiddle()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        await RunAsync(harness, "ALTER TABLE catalogue.product_release_images RENAME TO away");

        await FluentActions.Awaiting(() => EnsureAsync(harness)).Should().ThrowAsync<Exception>();
        await RunAsync(harness, "ALTER TABLE catalogue.away RENAME TO product_release_images");
        var stopped = await harness.ProductReleases.GetAllAsync();
        await EnsureAsync(harness);

        stopped.Should().BeEmpty("the release and its images are one transaction");
        (await harness.ProductReleases.GetAllAsync()).Should().ContainSingle();
    }

    [Fact]
    public async Task Ensure_ShouldMakeNoRelease_WhenNoProductIsPublic()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready() with { Status = ProductStatus.Draft });

        await EnsureAsync(harness);
        var unavailable = (await FluentActions.Awaiting(() => harness.Feed.BuildAsync("uz", Ct))
            .Should().ThrowAsync<CatalogueRejection>()).Which;

        (await harness.ProductReleases.GetAllAsync()).Should().BeEmpty();
        unavailable.StatusCode.Should().Be(503);
    }

    [Fact]
    public async Task Boot_ShouldReleaseNothingNew_WhenAPersonSavesWhileItReads()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        await EnsureAsync(harness);
        await harness.Earlier.SavePriceAsync(140_000, "nimcha-v01");
        var live = await harness.Get<LatestProductReleaseService>().FindAsync(Ct);
        var saved = await harness.Get<ProductReleaseDraftService>().BuildAsync(Ct);

        var whole = await harness.Get<EarlierBuildDraftService>().FindAsync(live, saved, Ct);
        await harness.Settings.SaveAsync(CatalogueSettings.Default() with { PriceNote = "Ask us" }, 0, Ct);
        var kept = await harness.Get<EarlierBuildDraftService>().FindAsync(live, saved, Ct);

        whole!.Snapshot.Products[0].Pricing!.Retail.Should().Be(140_000);
        kept!.Snapshot.Should().BeEquivalentTo(live!.Snapshot);
    }

    [Fact]
    public async Task Release_ShouldEqualWhatAPublishWouldMake_WhenNothingWasSavedSince()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());

        await EnsureAsync(harness);
        var changes = await harness.ProductReleases.ChangesAsync();

        changes.HasChanges.Should().BeFalse();
        changes.LiveRelease!.Revision.Should().Be(1);
    }

    [Fact]
    public async Task Publish_ShouldHappenOnce_WhenTwoPeoplePublishTheSameReviewAtOnce()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        await SeedAsync(harness, ProductFixtures.Ready());
        await EnsureAsync(harness);
        await harness.Settings.SaveAsync(CatalogueSettings.Default() with { PriceNote = "Ask us" }, 0, Ct);
        var fingerprint = (await harness.ProductReleases.ChangesAsync()).Fingerprint;

        var statuses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(async () =>
        {
            try
            {
                await harness.ProductReleases.PublishAsync(fingerprint);
                return 200;
            }
            catch (CatalogueRejection refused)
            {
                return refused.StatusCode;
            }
        })));

        statuses.Order().Should().Equal(200, 409, 409, 409, 409, 409);
        (await harness.ProductReleases.GetAllAsync()).Select(release => release.Revision).Should().Equal(2, 1);
    }

    private static Task EnsureAsync(CatalogueHarness harness)
    {
        return harness.Get<SystemProductReleaseService>().EnsureAsync(Ct);
    }

    private static Task RunAsync(CatalogueHarness harness, string sql)
    {
        return harness.Get<OcharoCatalogueDbContext>().Database.ExecuteSqlRawAsync(sql, Ct);
    }

    // As an earlier build left it: the first release shows nothing this build saved.
    private static async Task SeedAsync(CatalogueHarness harness, ProductDocument product)
    {
        var now = harness.Clock.GetUtcNow();
        await harness.Get<ICatalogueRepository>().InsertProductAsync(ProductProjections.ToRecord(product, 1, now, now), "Seed", Ct);
        await harness.Earlier.ForgetWhoSavedAsync();
    }
}
