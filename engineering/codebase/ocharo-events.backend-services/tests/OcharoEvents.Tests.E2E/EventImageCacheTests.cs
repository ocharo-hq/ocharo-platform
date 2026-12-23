using System.Net;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Internal;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoEvents.Tests.E2E;

/// <summary>The image route reuses signed links for less than their life, and only behind the access check.</summary>
public sealed class EventImageCacheTests
{
    private static readonly string Catalog =
        $"/api/organizations/{EventsTestIdentity.Organization}/events-api/api/events/v1/catalogs/ocharo-fashion";
    private static readonly Guid FashionWeek = Guid.Parse("22222222-2222-4222-8222-222222222222");
    private static readonly string Image = $"{Catalog}/events/{FashionWeek}/images/0";
    private const string Source = "https://source.example.test/runway.jpg";

    private static readonly Dictionary<string, string?> FilesOn = new()
    {
        ["Files:BaseUrl"] = "https://files.example.test/",
        ["Files:ApiKey"] = "test-read-only-key",
    };

    private static RecordingEventsBrokers TwoCopies() => new()
    {
        Images = [Copy("0197a8a0-1111-7aaa-8bbb-000000000001"), Copy("0197a8a0-2222-7aaa-8bbb-000000000002")],
    };

    private static EventImage Copy(string file) => new() { Url = Source, FileRef = file };

    [Fact]
    public async Task Image_ShouldReuseTheSignedLink_ForTheSameEventAndIndex_AndAskAgainForAnotherIndex()
    {
        var events = TwoCopies();
        var files = new FakeFileUrlsBroker();
        await using var host = EventsHost.Create(FilesOn, events, files: files);
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);
        using var editor = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Editor);

        using var first = await viewer.GetAsync(Image);
        using var again = await editor.GetAsync(Image);

        again.StatusCode.Should().Be(HttpStatusCode.Found);
        again.Headers.Location.Should().Be(first.Headers.Location);
        events.Of("GetEventAsync").Should().ContainSingle();
        files.Issued.Should().ContainSingle();

        using var other = await viewer.GetAsync($"{Catalog}/events/{FashionWeek}/images/1");

        other.Headers.Location.Should().NotBe(first.Headers.Location);
        files.Issued.Should().HaveCount(2);
    }

    [Fact]
    public async Task Image_ShouldNotCacheARefusalOrASourceLink()
    {
        var events = TwoCopies();
        var files = new FakeFileUrlsBroker { Failure = AppErrorFactory.ExternalUnavailable("down") };
        await using var host = EventsHost.Create(FilesOn, events, files: files);
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);

        events.Failure = AppErrorFactory.NotFound("The event was not found.");
        using var refused = await viewer.GetAsync(Image);
        events.Failure = null;
        using var fallback = await viewer.GetAsync(Image);
        files.Failure = null;
        using var signed = await viewer.GetAsync(Image);

        refused.StatusCode.Should().Be(HttpStatusCode.NotFound);
        fallback.Headers.Location.Should().Be(new Uri(Source));
        signed.Headers.Location!.AbsoluteUri.Should().StartWith(FakeFileUrlsBroker.ContentHost);
        events.Of("GetEventAsync").Should().HaveCount(3);
    }

    [Fact]
    public async Task Image_ShouldStillRefuseEveryoneElse_AfterTheLinkIsCached()
    {
        var events = TwoCopies();
        await using var host = EventsHost.Create(FilesOn, events, files: new FakeFileUrlsBroker());
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);
        using var anonymous = EventsTestIdentity.Anonymous(host.Factory);
        (await viewer.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.Found);

        foreach (var person in new[] { EventsTestIdentity.Outsider, EventsTestIdentity.Unaffiliated,
            EventsTestIdentity.Billing })
        {
            using var client = await EventsTestIdentity.SignedIn(host.Factory, person);
            (await client.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.NotFound, person.Subject);
        }

        (await anonymous.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await viewer.GetAsync(Image.Replace("/ocharo-fashion/", "/another/"))).StatusCode
            .Should().Be(HttpStatusCode.NotFound);
        events.Of("GetEventAsync").Should().ContainSingle();
    }

    [Fact]
    public async Task Image_ShouldSignAnew_OnceTheReuseWindowPasses()
    {
        var events = TwoCopies();
        var files = new FakeFileUrlsBroker();
        var clock = new TestClock();
        await using var host = EventsHost.Create(FilesOn, events, files: files,
            services: services => services.Configure<MemoryCacheOptions>(options => options.Clock = clock));
        using var viewer = await EventsTestIdentity.SignedIn(host.Factory, EventsTestIdentity.Viewer);
        (await viewer.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.Found);

        clock.UtcNow += TimeSpan.FromSeconds(179);
        (await viewer.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.Found);
        files.Issued.Should().ContainSingle();

        clock.UtcNow += TimeSpan.FromSeconds(2);
        (await viewer.GetAsync(Image)).StatusCode.Should().Be(HttpStatusCode.Found);
        files.Issued.Should().HaveCount(2);
    }

    private sealed class TestClock : ISystemClock
    {
        public DateTimeOffset UtcNow { get; set; } = DateTimeOffset.UtcNow;
    }
}
