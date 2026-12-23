using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Infrastructure.Brand.Caching;

namespace OcharoBrand.Tests.Unit;

/// <summary>O1: readers share one kit read, a write drops it, and a read begun before it is never kept.</summary>
public sealed class PublicKitCacheTests
{
    private readonly ManualTime time = new();

    [Fact]
    public async Task GetAsync_ShouldReadOnceForEveryone_WhenReadersArriveTogether()
    {
        using var cache = new PublicKitCache(time);
        var reads = 0;
        var gate = new TaskCompletionSource();

        var readers = Enumerable.Range(0, 20).Select(_ => cache.GetAsync(async _ =>
        {
            Interlocked.Increment(ref reads);
            await gate.Task;
            return Snapshot(1);
        }, default)).ToList();
        gate.SetResult();
        var kits = await Task.WhenAll(readers);

        reads.Should().Be(1);
        kits.Should().AllSatisfy(kit => kit!.Release.Version.Should().Be(1));
    }

    [Fact]
    public async Task GetAsync_ShouldReadAgain_WhenTheSnapshotExpiredOrWasCleared()
    {
        using var cache = new PublicKitCache(time);
        var version = 0;
        Task<PublicKitSnapshot?> Load(CancellationToken ct) => Task.FromResult<PublicKitSnapshot?>(Snapshot(++version));

        await cache.GetAsync(Load, default);
        var kept = await cache.GetAsync(Load, default);
        time.Advance(TimeSpan.FromSeconds(30));
        var expired = await cache.GetAsync(Load, default);
        cache.Clear();
        var cleared = await cache.GetAsync(Load, default);

        new[] { kept, expired, cleared }.Select(kit => kit!.Release.Version).Should().Equal(1, 2, 3);
    }

    [Fact]
    public async Task GetAsync_ShouldNotKeepTheSnapshot_WhenAWriteFinishedDuringTheRead()
    {
        using var cache = new PublicKitCache(time);

        var before = await cache.GetAsync(_ =>
        {
            cache.Clear();
            return Task.FromResult<PublicKitSnapshot?>(Snapshot(1));
        }, default);
        var after = await cache.GetAsync(_ => Task.FromResult<PublicKitSnapshot?>(Snapshot(2)), default);

        before!.Release.Version.Should().Be(1);
        after!.Release.Version.Should().Be(2);
    }

    private PublicKitSnapshot Snapshot(int version) => new()
    {
        Release = new BrandRelease(version, time.GetUtcNow(), "", new BrandIdentity { Name = "Ocharo" }, new Dictionary<string, LogoVersion>()),
        Palette = [],
        Logos = new Dictionary<string, PublicKitLogo>(),
        ExpiresAt = time.GetUtcNow().AddSeconds(30),
    };
}
