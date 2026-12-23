using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Infrastructure.Catalogue.Designs.FoundationServices;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>How a design save finds out that its images belong to products.</summary>
public sealed class DesignImageMatchTests : IAsyncDisposable
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());
    private readonly ConcurrentQueue<string> calls = new();

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Save_ShouldNotSearchTheProductsPerImage_WhenTheDesignShowsSeveral()
    {
        var images = await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81, 82, 83);

        var saved = await SaveAsync(images.Select(image => image.Sha256));

        saved.Should().BeTrue();
        calls.Should().NotContain(nameof(ICatalogueRepository.GetProductsByMediaHashAsync));
        calls.Should().OnlyHaveUniqueItems();
    }

    [Fact]
    public async Task Save_ShouldBeRefused_WhenAStoredImageBelongsToNoProduct()
    {
        var images = await new ReleaseSeeder(host.Factory.Services).SeedProductAsync(81);
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var stray = await scope.ServiceProvider.GetRequiredService<IMediaStore>().StoreAsync(CatalogueHarness.Png(84), Ct);

        (await SaveAsync([images[0].Sha256])).Should().BeTrue();
        (await SaveAsync([images[0].Sha256, stray.Sha256])).Should().BeFalse();
        (await SaveAsync([new string('a', 64)])).Should().BeFalse();
    }

    private async Task<bool> SaveAsync(IEnumerable<string> hashes)
    {
        await using var scope = host.Factory.Services.CreateAsyncScope();
        var save = new DesignSaveService(
            scope.ServiceProvider.GetRequiredService<IDesignRepository>(),
            RecordedCalls.Of(scope.ServiceProvider.GetRequiredService<ICatalogueRepository>(), calls),
            TimeProvider.System);
        var snapshot = JsonNode.Parse(ReleaseSeeder.Snapshot($"spring-{Guid.NewGuid():N}").GetRawText())!;
        snapshot["pages"]![0]!["elements"] = new JsonArray(hashes.Select(Photo).ToArray());
        var input = new CatalogueDesignInput("Spring", JsonSerializer.SerializeToElement(snapshot));
        return (await save.SaveAsync(null, input, Ct)).IsSuccess;
    }

    private static JsonNode Photo(string hash, int index)
    {
        return new JsonObject
        {
            ["id"] = $"photo-{index}",
            ["label"] = "Photo",
            ["type"] = "image",
            ["x"] = 0,
            ["y"] = 0,
            ["width"] = 50,
            ["height"] = 50,
            ["src"] = $"/api/catalogue/media/{hash}",
        };
    }
}
