using System.Net;
using System.Net.Http.Headers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>How a published PDF is read in parts, asked about without its bytes, and not sent twice.</summary>
public sealed class ReleaseDownloadTests : IAsyncDisposable
{
    private readonly CatalogueHost host = CatalogueHost.Create(new Dictionary<string, string?>());

    public ValueTask DisposeAsync()
    {
        return host.DisposeAsync();
    }

    [Fact]
    public async Task Download_ShouldAnswerThePartAsked_WhenAReaderNamesARange()
    {
        var (client, address) = await PublishAsync();
        var whole = await client.GetByteArrayAsync(address);
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        request.Headers.Range = new RangeHeaderValue(100, 299);

        using var part = await client.SendAsync(request);

        part.StatusCode.Should().Be(HttpStatusCode.PartialContent);
        part.Content.Headers.ContentRange!.ToString().Should().Be($"bytes 100-299/{whole.Length}");
        (await part.Content.ReadAsByteArrayAsync()).Should().Equal(whole[100..300]);
    }

    [Fact]
    public async Task Download_ShouldAnswerTheEnd_WhenAReaderAsksForTheLastBytes()
    {
        var (client, address) = await PublishAsync();
        var whole = await client.GetByteArrayAsync(address);
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        request.Headers.Range = new RangeHeaderValue(null, 50);

        using var part = await client.SendAsync(request);

        part.StatusCode.Should().Be(HttpStatusCode.PartialContent);
        (await part.Content.ReadAsByteArrayAsync()).Should().Equal(whole[^50..]);
    }

    [Fact]
    public async Task Download_ShouldRefuseTheRange_WhenItStartsPastTheEnd()
    {
        var (client, address) = await PublishAsync();
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        request.Headers.Range = new RangeHeaderValue(1_000_000_000, null);

        using var refused = await client.SendAsync(request);

        refused.StatusCode.Should().Be(HttpStatusCode.RequestedRangeNotSatisfiable);
    }

    [Fact]
    public async Task Download_ShouldSendTheWholeFile_WhenTheReaderHoldsAPartOfAnotherOne()
    {
        var (client, address) = await PublishAsync();
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        request.Headers.Range = new RangeHeaderValue(100, 299);
        request.Headers.IfRange = new RangeConditionHeaderValue("\"another\"");

        using var whole = await client.SendAsync(request);

        whole.StatusCode.Should().Be(HttpStatusCode.OK);
        whole.Content.Headers.ContentRange.Should().BeNull();
    }

    [Theory]
    [InlineData("catalogue.pdf")]
    [InlineData("page-cover.png")]
    [InlineData("page-cover.png/preview")]
    public async Task Head_ShouldTellTheSizeAndTag_WithoutTheBytes(string asset)
    {
        var (client, pdf) = await PublishAsync();
        var address = pdf.Replace("catalogue.pdf", asset, StringComparison.Ordinal);
        using var read = await client.GetAsync(address);
        var bytes = await read.Content.ReadAsByteArrayAsync();

        using var head = await client.SendAsync(new HttpRequestMessage(HttpMethod.Head, address));

        head.StatusCode.Should().Be(HttpStatusCode.OK);
        head.Content.Headers.ContentLength.Should().Be(bytes.Length);
        head.Content.Headers.ContentType.Should().Be(read.Content.Headers.ContentType);
        head.Headers.ETag.Should().Be(read.Headers.ETag).And.NotBeNull();
        head.Headers.CacheControl!.NoStore.Should().BeTrue();
        (await head.Content.ReadAsByteArrayAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task Download_ShouldAnswerNotModified_WhenTheReaderHoldsTheFile()
    {
        var (client, address) = await PublishAsync();
        using var first = await client.GetAsync(address);
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        request.Headers.IfNoneMatch.Add(first.Headers.ETag!);

        using var again = await client.SendAsync(request);

        again.StatusCode.Should().Be(HttpStatusCode.NotModified);
        (await again.Content.ReadAsByteArrayAsync()).Should().BeEmpty();
    }

    [Fact]
    public async Task Head_ShouldAnswerNotFound_WhenTheReleaseIsWithdrawn()
    {
        var (client, address) = await PublishAsync(isWithdrawn: true);

        using var head = await client.SendAsync(new HttpRequestMessage(HttpMethod.Head, address));

        head.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    private async Task<(HttpClient Client, string Address)> PublishAsync(bool isWithdrawn = false)
    {
        var seeder = new ReleaseSeeder(host.Factory.Services);
        await seeder.SeedProductAsync(81);
        CataloguePreparedRelease release = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(release);
        if (isWithdrawn)
        {
            await seeder.Releases.WithdrawAsync(release.DesignId, release.DesignRevision, CancellationToken.None);
        }

        return (
            CatalogueSignIn.CreateClient(host.Factory, null),
            $"/api/public/catalogue/editions/spring/assets/catalogue.pdf?locale=en&release={release.Id}");
    }
}
