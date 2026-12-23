using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Designs.Queries;
using OcharoCatalogue.Application.Catalogue.Exporting.Queries;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.QueryHandlers;
using OcharoCatalogue.Infrastructure.Catalogue.Exporting.QueryHandlers;
using OcharoCatalogue.Infrastructure.Catalogue.Media.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.QueryHandlers;
using OcharoCatalogue.Infrastructure.Catalogue.Settings.FoundationServices;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>Small questions read small answers: no image check, design save or edition loads whole tables.</summary>
public sealed class CatalogueReadCostTests : IAsyncDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private readonly ConcurrentQueue<string> calls = new();
    private readonly ReleaseSeeder seeder;

    public CatalogueReadCostTests()
    {
        seeder = new ReleaseSeeder(host.Factory.Services);
    }

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task ImageAccess_ShouldAskOnlyForTheImage_WhenItIsUnknown()
    {
        var access = new MediaAccessService(
            Recorded<ICatalogueRepository>(),
            Recorded<IProductReleaseRepository>(),
            Recorded<IDesignRepository>());

        var isPublic = await access.IsPublicAsync(new string('0', 64), Ct);

        isPublic.Should().BeFalse();
        calls.Should().Equal(nameof(ICatalogueRepository.FindMediaAsync));
    }

    [Fact]
    public async Task ImageAccess_ShouldReadOnlyMatchingRows_WhenTheImageIsStored()
    {
        var shown = await seeder.SeedProductAsync(81);
        await seeder.PublishAsync(await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id));
        var access = new MediaAccessService(
            Recorded<ICatalogueRepository>(),
            Recorded<IProductReleaseRepository>(),
            Recorded<IDesignRepository>());

        var isPublic = await access.IsPublicAsync(shown[0].Sha256, Ct);

        isPublic.Should().BeTrue();
        calls.Should().NotContain(nameof(ICatalogueRepository.GetProductsAsync));
        calls.Should().OnlyHaveUniqueItems();
    }

    [Fact]
    public async Task DesignSave_ShouldAskOnceForAllImages_WhenItShowsSeveral()
    {
        await seeder.SeedProductAsync(81, 82, 83);
        var save = new DesignSaveService(
            Recorded<IDesignRepository>(),
            Recorded<ICatalogueRepository>(),
            TimeProvider.System);

        var saved = await save.SaveAsync(null, new CatalogueDesignInput("Spring", ReleaseSeeder.Snapshot()), Ct);

        saved.IsSuccess.Should().BeTrue();
        calls.Should().NotContain(nameof(ICatalogueRepository.GetProductsAsync));
        calls.Should().OnlyHaveUniqueItems();
    }

    [Fact]
    public async Task Edition_ShouldNotReadEveryPublication_WhenOneIsAsked()
    {
        await seeder.SeedProductAsync(81);
        await seeder.PublishAsync(await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id));
        var handler = new EditionGetBySlugQueryHandler(Recorded<IDesignRepository>());

        var edition = await handler.HandleAsync(new EditionGetBySlugQuery { Slug = "spring", Locale = "en" }, Ct);

        edition.IsSuccess.Should().BeTrue();
        calls.Should().Equal(nameof(IDesignRepository.PublishedLocalesAsync), nameof(IDesignRepository.PublishedAsync));
    }

    [Fact]
    public async Task Lists_ShouldLoadNoDocument_WhenTheGalleryAndTheEditionsAreRead()
    {
        await seeder.SeedProductAsync(81);
        await seeder.PublishAsync(await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id));

        var cards = await new DesignGetAllQueryHandler(Recorded<IDesignRepository>()).HandleAsync(new DesignGetAllQuery { Archived = false }, Ct);
        var editions = await new EditionGetAllQueryHandler(Recorded<IDesignRepository>()).HandleAsync(new EditionGetAllQuery { Locale = "en" }, Ct);

        cards.IsSuccess.Should().BeTrue();
        editions.IsSuccess.Should().BeTrue();
        calls.Should().Equal(nameof(IDesignRepository.SummariesAsync), nameof(IDesignRepository.EditionsAsync));
    }

    [Fact]
    public async Task JsonExport_ShouldReadReleasesAndImagesOnce_WhenDesignsHaveSeveral()
    {
        await seeder.SeedProductAsync(81, 82);
        foreach (var slug in new[] { "spring", "autumn" })
        {
            var design = await seeder.SaveDesignAsync(slug);
            await seeder.PrepareAsync(design.Id);
            await seeder.PublishAsync(await seeder.PrepareAsync(design.Id));
        }

        var products = Recorded<ICatalogueRepository>();
        var export = await new ExportJsonGetQueryHandler(
            products,
            Recorded<IDesignRepository>(),
            Recorded<IProductReleaseRepository>(),
            new CatalogueSettingsService(products),
            TimeProvider.System).HandleAsync(new ExportJsonGetQuery(), Ct);
        var bundle = JsonDocument.Parse(export.Match(ok => ok.Data, fail => throw new CatalogueRejection(fail.Error))).RootElement;

        calls.Should().OnlyHaveUniqueItems();
        bundle.GetProperty("releases").EnumerateArray().Select(release => release.GetProperty("slug").GetString())
            .Should().Equal("spring", "spring", "autumn", "autumn");
        bundle.GetProperty("releases").EnumerateArray().Select(release => release.GetProperty("isCurrent").GetBoolean())
            .Should().Equal(true, false, true, false);
        bundle.GetProperty("media").GetArrayLength().Should().Be(2);
    }

    private T Recorded<T>() where T : class
    {
        return RecordedCalls.Of(host.Factory.Services.CreateScope().ServiceProvider.GetRequiredService<T>(), calls);
    }
}
