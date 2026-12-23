using AwesomeAssertions;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Infrastructure.Files.Services;
using WoD.Sdk.Beta.Be.Foundation.Results;
using Xunit;

namespace BrandWorkspace.Tests.Unit;

/// <summary>Thumbnails made from stored bytes: how many at once, and that none is left waiting.</summary>
public sealed class ThumbnailServiceTests
{
    [Fact]
    public async Task Open_ShouldReadAndDecodeAFewAtOnce_AndLetEveryoneThrough()
    {
        var service = new ThumbnailService(NoDeskFiles.Instance, null!);
        var release = new TaskCompletionSource();
        int running = 0, reads = 0;
        async Task<Result<byte[]>> ReadAsync(CancellationToken token)
        {
            Interlocked.Increment(ref reads);
            Interlocked.Increment(ref running).Should().BeLessThanOrEqualTo(ThumbnailService.MaximumDecodes);
            await release.Task;
            Interlocked.Decrement(ref running);
            return Result<byte[]>.Fail(DeskErrors.NotFound("Gone."));
        }

        var opened = Enumerable.Range(0, 8)
            .Select(_ => service.OpenAsync("image/png", null, ReadAsync, CancellationToken.None))
            .ToArray();
        using var left = new CancellationTokenSource();
        var abandoned = service.OpenAsync("image/png", null, ReadAsync, left.Token);
        reads.Should().Be(ThumbnailService.MaximumDecodes, "the others wait without their bytes");
        await left.CancelAsync();
        await abandoned.Invoking(task => task).Should().ThrowAsync<OperationCanceledException>();

        release.SetResult();
        await Task.WhenAll(opened);
        reads.Should().Be(opened.Length);
    }

    [Fact]
    public async Task Open_ShouldFindNone_WhenTheMediaIsNoImage()
    {
        var opened = await new ThumbnailService(NoDeskFiles.Instance, null!).OpenAsync(
            "application/pdf",
            null,
            _ => throw new InvalidOperationException("A PDF is never read."),
            CancellationToken.None);

        opened.IsFailure(out var error, out _).Should().BeTrue();
        error!.Message.Should().Be("This media has no thumbnail.");
    }
}
