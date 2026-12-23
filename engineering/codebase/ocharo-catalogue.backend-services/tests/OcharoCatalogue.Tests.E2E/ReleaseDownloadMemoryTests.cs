using System.Net;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OcharoCatalogue.Persistence;
using Xunit.Abstractions;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>What readers of a large PDF cost in memory; it runs alone, since it reads the process.</summary>
[Collection(nameof(ReleaseDownloadMemoryTests))]
[CollectionDefinition(nameof(ReleaseDownloadMemoryTests), DisableParallelization = true)]
public sealed class ReleaseDownloadMemoryTests(ITestOutputHelper output) : IAsyncDisposable
{
    private const int FileBytes = 24 * 1024 * 1024;
    private const int Readers = 6;

    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Download_ShouldNeverHoldTheFile_WhenManyReadIt()
    {
        // Over a socket, as deployed: the in-memory test server copies every body it passes on.
        host.Factory.UseKestrel(options => options.Listen(IPAddress.Loopback, 0));
        host.Factory.StartServer();
        var address = await PublishAsync(RandomNumberGenerator.GetBytes(FileBytes));
        using var client = CatalogueSignIn.CreateClient(host.Factory, null, host.Factory.ClientOptions.BaseAddress.ToString());
        await ReadAsync(client, address);

        var before = GC.GetTotalAllocatedBytes(true);
        var lengths = await Task.WhenAll(Enumerable.Range(0, Readers).Select(_ => ReadAsync(client, address)));
        var allocated = GC.GetTotalAllocatedBytes(true) - before;

        output.WriteLine($"{(long)FileBytes * Readers >> 20} MiB read, {allocated >> 20} MiB allocated");
        lengths.Should().AllBeEquivalentTo((long)FileBytes);
        allocated.Should().BeLessThan(FileBytes, "a download that holds the file takes its size for each reader");
    }

    private static async Task<long> ReadAsync(HttpClient client, string address)
    {
        using var response = await client.GetAsync(address, HttpCompletionOption.ResponseHeadersRead);
        response.EnsureSuccessStatusCode();
        await using var body = await response.Content.ReadAsStreamAsync();
        var piece = new byte[64 * 1024];
        var total = 0L;
        while (await body.ReadAsync(piece) is var read and > 0)
        {
            total += read;
        }

        return total;
    }

    private async Task<string> PublishAsync(byte[] pdf)
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        var release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(release);
        var hash = release.Assets["catalogue.pdf"];
        await using var scope = host.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<OcharoCatalogueDbContext>().CatalogueReleaseAssets
            .Where(asset => asset.Sha256 == hash)
            .ExecuteUpdateAsync(set => set.SetProperty(asset => asset.Bytes, pdf));
        return $"/api/public/catalogue/editions/spring/assets/catalogue.pdf?locale=en&release={release.Id}";
    }
}
