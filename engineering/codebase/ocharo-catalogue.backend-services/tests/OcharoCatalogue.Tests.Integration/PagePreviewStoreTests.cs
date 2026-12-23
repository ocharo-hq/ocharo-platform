using System.Collections.Concurrent;
using OcharoCatalogue.Infrastructure.Catalogue.Publishing.Stores;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Tests.Integration;

/// <summary>How many page images are decoded at once, and how often each of them is.</summary>
public sealed class PagePreviewStoreTests
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    [Fact]
    public async Task Preview_ShouldBeMadeOnce_WhenManyAskForThePageTogether()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var previews = harness.Get<PagePreviewStore>();
        var reads = 0;

        async Task<byte[]?> ReadAsync(CancellationToken token)
        {
            Interlocked.Increment(ref reads);
            await Task.Delay(100, token);
            return CatalogueHarness.Png(81);
        }

        var made = await Task.WhenAll(Enumerable.Range(0, 30).Select(_ => Task.Run(async () =>
        {
            await using var preview = await previews.OpenAsync(Sha(1), ReadAsync, Ct);
            using var bytes = new MemoryStream();
            await preview!.CopyToAsync(bytes);
            return bytes.ToArray();
        })));

        reads.Should().Be(1);
        made.Should().AllSatisfy(preview => preview.Should().NotBeEmpty().And.Equal(made[0]));
    }

    [Fact]
    public async Task Previews_ShouldBeMadeAFewAtATime_AndRefusedBeyondTheQueue()
    {
        await using var harness = await CatalogueHarness.CreateAsync();
        var previews = harness.Get<PagePreviewStore>();
        var start = new TaskCompletionSource();
        var running = 0;
        var peaks = new ConcurrentBag<int>();

        async Task<byte[]?> ReadAsync(CancellationToken token)
        {
            peaks.Add(Interlocked.Increment(ref running));
            await start.Task.WaitAsync(token);
            await Task.Delay(10, token);
            Interlocked.Decrement(ref running);
            return CatalogueHarness.Png(81);
        }

        var accepted = Enumerable.Range(0, 34).Select(number => previews.OpenAsync(Sha(number), ReadAsync, Ct)).ToArray();
        var refused = await FluentActions.Awaiting(() => previews.OpenAsync(Sha(99), ReadAsync, Ct))
            .Should().ThrowAsync<AppException>();
        start.SetResult();
        await Task.WhenAll(accepted);

        refused.Which.Error.Type.Should().Be(AppErrorType.TooManyRequests);
        peaks.Should().HaveCount(34);
        peaks.Max().Should().Be(2);
    }

    private static string Sha(int number)
    {
        return number.ToString("x64");
    }
}
