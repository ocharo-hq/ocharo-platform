using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Net.Http.Headers;
using OcharoCatalogue.Application.Catalogue.Media.Services;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>An image's bytes over HTTP: the member-only content route, and every image route's tags.</summary>
public sealed class MediaContentRouteTests : IAsyncDisposable
{
    private readonly MeteredFiles files = new();
    private readonly List<IAsyncDisposable> hosts = [];

    public async ValueTask DisposeAsync()
    {
        foreach (var host in Enumerable.Reverse(hosts))
        {
            await host.DisposeAsync();
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ContentRoute_ShouldSendTheStoredBytes_WhenAMemberAsks(bool onFiles)
    {
        var (factory, image, bytes) = await StartAsync(onFiles);
        using var member = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Viewer);

        using var response = await member.GetAsync(Content(image));

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await response.Content.ReadAsByteArrayAsync()).Should().Equal(bytes);
        response.Content.Headers.ContentType?.MediaType.Should().Be("image/png");
        response.Content.Headers.ContentLength.Should().Be(bytes.Length);
        response.Headers.GetValues(HeaderNames.XContentTypeOptions).Should().Equal("nosniff");
        response.Headers.CacheControl?.ToString().Should().Be("private");
        response.Headers.ETag?.Tag.Should().Be($"\"{image.Sha256}\"");
    }

    [Theory]
    [InlineData(null, HttpStatusCode.Unauthorized)]
    [InlineData(CatalogueSignIn.Outsider, HttpStatusCode.Forbidden)]
    public async Task ContentRoute_ShouldRefuse_WhenTheCallerIsNoMember(string? person, HttpStatusCode expected)
    {
        var (factory, image, _) = await StartAsync(false);
        using var client = CatalogueSignIn.CreateClient(factory, person);

        using var response = await client.GetAsync(Content(image));

        response.StatusCode.Should().Be(expected);
    }

    [Theory]
    [InlineData("0000000000000000000000000000000000000000000000000000000000000000")]
    [InlineData("not-a-hash")]
    public async Task ContentRoute_ShouldAnswerNotFound_WhenTheHashIsUnknown(string hash)
    {
        var (factory, _, _) = await StartAsync(false);
        using var member = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Viewer);

        using var response = await member.GetAsync($"/api/catalogue/media/{hash}/content");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType?.MediaType.Should().Be("application/problem+json");
    }

    [Fact]
    public async Task ContentRoute_ShouldSayWhy_WhenFilesCannotServeTheImage()
    {
        var (factory, image, _) = await StartAsync(true);
        using var member = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Viewer);

        files.Unavailable = true;
        using var down = await member.GetAsync(Content(image));
        files.Unavailable = false;
        files.Purge(image.FileId!);
        using var gone = await member.GetAsync(Content(image));

        down.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        gone.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task ContentRoute_ShouldStayOnThisOrigin_WhenImagesAreReadableElsewhere()
    {
        var (factory, image, _) = await StartAsync(false);
        using var member = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Viewer);

        using var content = await member.GetAsync(Content(image));
        using var original = await member.GetAsync($"/api/catalogue/media/{image.Sha256}");

        content.Headers.Contains(HeaderNames.AccessControlAllowOrigin).Should().BeFalse();
        content.Headers.TryGetValues("Cross-Origin-Resource-Policy", out var policy);
        policy.Should().NotContain("cross-origin");
        original.Headers.GetValues(HeaderNames.AccessControlAllowOrigin).Should().Equal("*");
    }

    [Theory]
    [InlineData("", false)]
    [InlineData("/preview", false)]
    [InlineData("/content", false)]
    [InlineData("/content", true)]
    public async Task ImageRoutes_ShouldAnswerNotModified_WhenTheCallerHoldsTheBytes(string suffix, bool onFiles)
    {
        var (factory, image, _) = await StartAsync(onFiles);
        using var member = CatalogueSignIn.CreateClient(factory, CatalogueSignIn.Viewer);
        var address = $"/api/catalogue/media/{image.Sha256}{suffix}";
        using var first = await member.GetAsync(address);
        using var again = new HttpRequestMessage(HttpMethod.Get, address);
        again.Headers.IfNoneMatch.Add(first.Headers.ETag!);

        using var second = await member.SendAsync(again);

        second.StatusCode.Should().Be(HttpStatusCode.NotModified);
        (await second.Content.ReadAsByteArrayAsync()).Should().BeEmpty();
    }

    private static string Content(MediaBlobRecord image)
    {
        return $"/api/catalogue/media/{image.Sha256}/content";
    }

    private async Task<(WebApplicationFactory<Program> Factory, MediaBlobRecord Image, byte[] Bytes)> StartAsync(bool onFiles)
    {
        var host = CatalogueHost.Create(new Dictionary<string, string?> { ["Files:BaseUrl"] = onFiles ? TestFiles.Url : null });
        hosts.Add(host);
        var factory = host.Factory;
        if (onFiles)
        {
            factory = files.Under(host);
            hosts.Add(factory);
        }

        var bytes = CatalogueHarness.Png(90);
        await using var scope = factory.Services.CreateAsyncScope();
        var image = await scope.ServiceProvider.GetRequiredService<IMediaStore>().StoreAsync(bytes, CancellationToken.None);
        return (factory, image, bytes);
    }
}
