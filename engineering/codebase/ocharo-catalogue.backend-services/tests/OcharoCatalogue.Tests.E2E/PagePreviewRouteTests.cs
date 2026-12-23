using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;
using OcharoCatalogue.Persistence;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What anonymous readers may cost the host when they ask for page previews.</summary>
public sealed class PagePreviewRouteTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Preview_ShouldBeServedAgain_WithoutReadingThePageImage()
    {
        var address = await PublishAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);
        var made = await client.GetByteArrayAsync(address);
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<OcharoCatalogueDbContext>().CatalogueReleaseAssets
            .ExecuteUpdateAsync(set => set.SetProperty(asset => asset.Bytes, new byte[] { 1 }));

        using var again = await client.GetAsync(address);

        again.StatusCode.Should().Be(HttpStatusCode.OK);
        (await again.Content.ReadAsByteArrayAsync()).Should().Equal(made);
    }

    [Fact]
    public async Task Preview_ShouldAskTheCallerToComeBack_WhenTooManyAreBeingMade()
    {
        var address = await PublishAsync();
        using var client = CatalogueSignIn.CreateClient(host.Factory, null);
        var previews = host.Factory.Services.GetRequiredService<PagePreviewStore>();
        var finish = new TaskCompletionSource<byte[]?>();
        var busy = Enumerable.Range(0, 34)
            .Select(number => previews.OpenAsync(number.ToString("x64"), _ => finish.Task, CancellationToken.None))
            .ToArray();

        using var refused = await client.GetAsync(address);
        finish.SetResult(null);
        await Task.WhenAll(busy);
        using var served = await client.GetAsync(address);

        refused.StatusCode.Should().Be(HttpStatusCode.TooManyRequests);
        refused.Headers.RetryAfter!.Delta.Should().BePositive();
        refused.Headers.CacheControl!.NoStore.Should().BeTrue();
        served.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    private async Task<string> PublishAsync()
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(release);
        return $"/api/public/catalogue/editions/spring/assets/page-cover.png/preview?locale=en&release={release.Id}";
    }
}
