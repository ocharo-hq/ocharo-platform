using System.Collections.Concurrent;
using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using OcharoCatalogue.Api.Catalogue.Core.Trackers;
using OcharoCatalogue.Domain.Catalogue.Models;
using WoD.Sdk.Beta.Be.Web.RateLimit;

namespace OcharoCatalogue.Tests.E2E;

/// <summary>Public reads are limited per address; a reader, a server and a member never reach the limit.</summary>
public sealed class PublicRequestLimitTests : IAsyncLifetime
{
    private const string Feed = "/api/public/catalogue?locale=en";
    private const string Editions = "/api/public/catalogue/editions";
    private const string Page = $"{Editions}/spring/assets/page-cover";
    private const string Limit = "RateLimits:Policies:public:PermitLimit";
    private const string Visitor = "203.0.113.7";
    private const string Neighbour = "203.0.113.8";
    private const string Ingress = "127.0.0.1";

    private readonly string database = CatalogueTestDatabase.For(Guid.NewGuid().ToString("N"));
    private readonly string files = Path.Combine(Path.GetTempPath(), "ocharo-catalogue-limit", $"{Guid.NewGuid():N}");
    private CatalogueHost seeded = null!;
    private string image = null!;
    private string release = null!;

    public async Task InitializeAsync()
    {
        seeded = CreateHost();
        var seeder = new ReleaseSeeder(seeded.Factory.Services);
        image = $"/api/catalogue/media/{(await seeder.SeedProductAsync(81))[0].Sha256}";
        var edition = await seeder.PrepareAsync((await seeder.SaveDesignAsync()).Id);
        await seeder.PublishAsync(edition);
        release = $"locale=en&release={edition.Id:D}";
        await seeder.ProductReleases.PublishNowAsync();
    }

    public async Task DisposeAsync()
    {
        await seeded.DisposeAsync();
        Directory.Delete(files, true);
    }

    [Fact]
    public async Task PublicRoutes_ShouldShareOneLimitPerAddress()
    {
        await using var host = CreateHost(7);
        foreach (var path in PublicPaths())
        {
            (await StatusAsync(host, path, Visitor)).Should().NotBe(StatusCodes.Status429TooManyRequests, path);
        }

        foreach (var path in PublicPaths())
        {
            (await StatusAsync(host, path, Visitor)).Should().Be(StatusCodes.Status429TooManyRequests, path);
        }

        (await StatusAsync(host, Feed, Neighbour)).Should().Be(StatusCodes.Status200OK);
        string[] others = ["/health", "/api/system/status", "/api/runtime-config", "/api/catalogue/products"];
        foreach (var path in others)
        {
            (await StatusAsync(host, path, Visitor)).Should().NotBe(StatusCodes.Status429TooManyRequests, path);
        }
    }

    [Fact]
    public async Task Refusal_ShouldSayWhenToAskAgain_ToAnySite()
    {
        await using var host = CreateHost(1);
        await StatusAsync(host, Feed, Visitor);

        var refused = await SendAsync(host, Feed, Visitor);

        refused.Response.StatusCode.Should().Be(StatusCodes.Status429TooManyRequests);
        refused.Response.ContentType.Should().StartWith("application/problem+json");
        int.Parse(refused.Response.Headers.RetryAfter.ToString()).Should().BeInRange(1, 60);
        refused.Response.Headers.AccessControlAllowOrigin.ToString().Should().Be("*");
        refused.Response.Headers.CacheControl.ToString().Should().Contain("no-store");
    }

    [Fact]
    public async Task Address_ShouldBeTheNetwork_WhenItIsIpv6()
    {
        await using var host = CreateHost(2);

        (await StatusAsync(host, Feed, "2001:db8:0:1::1")).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, Feed, "2001:db8:0:1:ffff::2")).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, Feed, "2001:db8:0:1:aaaa:bbbb:cccc:dddd")).Should()
            .Be(StatusCodes.Status429TooManyRequests, "one home or phone holds a whole /64");
        (await StatusAsync(host, Feed, "2001:db8:0:2::1")).Should().Be(StatusCodes.Status200OK);
        foreach (var mapped in new[] { "::ffff:203.0.113.10", "::ffff:203.0.113.11", "::ffff:203.0.113.12" })
        {
            (await StatusAsync(host, Feed, mapped)).Should().Be(StatusCodes.Status200OK, "it is one IPv4 address");
        }
    }

    [Fact]
    public async Task Address_ShouldComeFromTheIngressOnly_WhenAHeaderNamesOne()
    {
        await using var host = CreateHost(1);

        (await StatusAsync(host, Feed, Visitor, forwardedFor: "198.51.100.1")).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, Feed, Visitor, forwardedFor: "198.51.100.2")).Should()
            .Be(StatusCodes.Status429TooManyRequests, "a caller cannot name another address for itself");
        (await StatusAsync(host, Feed, Ingress, forwardedFor: "198.51.100.3")).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, Feed, Ingress, forwardedFor: "198.51.100.4")).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, Feed, Ingress, forwardedFor: "198.51.100.1, 198.51.100.4")).Should()
            .Be(StatusCodes.Status429TooManyRequests, "the ingress adds the last address, the caller wrote the first");
    }

    [Fact]
    public async Task Member_ShouldBeCountedAlone_WhenTheOfficeSharesAnAddress()
    {
        await using var host = CreateHost(1);

        (await StatusAsync(host, image, Visitor)).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, image, Visitor)).Should().Be(StatusCodes.Status429TooManyRequests);
        (await StatusAsync(host, image, Visitor, person: CatalogueSignIn.Owner)).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, image, Visitor, person: CatalogueSignIn.Editor)).Should().Be(StatusCodes.Status200OK);
        (await StatusAsync(host, image, Visitor, person: "nobody-known")).Should()
            .Be(StatusCodes.Status429TooManyRequests, "only a session makes a member");
    }

    [Fact]
    public async Task Visitor_ShouldNeverBeRefused_WhenOpeningAFullCatalogueTwice()
    {
        const int pages = 48;
        const int imagesPerPage = 12;
        string[] page = [$"{Page}.png/preview?{release}", $"{Page}.png?{release}", $"{Page}.pdf?{release}"];
        var open = Enumerable.Repeat(page.Concat(Enumerable.Repeat($"{image}/preview", imagesPerPage)), pages)
            .SelectMany(paths => paths)
            .Prepend($"{Editions}/spring?locale=en")
            .ToArray();

        var statuses = await StatusesAsync([.. open, .. open], Visitor);

        statuses.Should().HaveCount(1442).And.AllBeEquivalentTo(StatusCodes.Status200OK);
    }

    [Fact]
    public async Task Servers_ShouldNeverBeRefused_WhenBothReadTheFeedFromOneAddress()
    {
        const int blogPageViews = 1500;
        var marketing = CatalogueLocales.All.Select(FeedIn);
        var blog = Enumerable.Range(0, blogPageViews)
            .Select(view => FeedIn(CatalogueLocales.All[view % CatalogueLocales.All.Count]));

        var statuses = await StatusesAsync([.. blog, .. marketing], Neighbour);

        statuses.Should().AllBeEquivalentTo(StatusCodes.Status200OK);

        static string FeedIn(string locale) => $"/api/public/catalogue?locale={locale}";
    }

    [Fact]
    public async Task Visitor_ShouldBeServed_WhenVeryManyAddressesAskAtOnce()
    {
        const string cheap = "/api/public/catalogue?locale=none";
        const int limit = 100;
        await using var host = CreateHost(limit);
        var crowd = Enumerable.Range(0, PublicAddressTracker.MaximumAddressCount + 2_000)
            .Select(number => $"10.{number >> 16}.{number >> 8 & 255}.{number & 255}");
        await Parallel.ForEachAsync(crowd, async (address, _) => await StatusAsync(host, cheap, address));

        var statuses = new List<int>();
        for (var read = 0; read < limit + 1; read++)
        {
            statuses.Add(await StatusAsync(host, Feed, Visitor));
        }

        statuses.Take(limit / 2).Should().AllBeEquivalentTo(StatusCodes.Status200OK, "it shares its count with few others");
        statuses[^1].Should().Be(StatusCodes.Status429TooManyRequests, "a shared count is limited too");
    }

    [Fact]
    public async Task Limit_ShouldKeepItsRequests_WhenATargetSetsOnlyTheWindow()
    {
        await using var host = CreateHost(("RateLimits:Policies:public:Window", "00:02:00"));

        var usual = Policy(seeded);
        var changed = Policy(host);

        (usual.PermitLimit, usual.Window).Should().Be((3000, TimeSpan.FromMinutes(1)));
        (changed.PermitLimit, changed.Window).Should().Be((3000, TimeSpan.FromMinutes(2)));
    }

    private static RateLimitPolicySettings Policy(CatalogueHost host)
    {
        return host.Factory.Services.GetRequiredService<IOptions<RateLimitSettings>>().Value.Policies["public"];
    }

    private string[] PublicPaths()
    {
        return
        [
            Feed,
            $"{Editions}?locale=en",
            $"{Editions}/spring?locale=en",
            $"{Page}.pdf?{release}",
            $"{Page}.png/preview?{release}",
            image,
            $"{image}/preview",
        ];
    }

    private CatalogueHost CreateHost(int limit)
    {
        return CreateHost((Limit, $"{limit}"));
    }

    private CatalogueHost CreateHost(params (string Key, string Value)[] settings)
    {
        var all = new Dictionary<string, string?>
        {
            [CatalogueTestDatabase.ConnectionKey] = database,
            ["Catalogue:DataRoot"] = files,
        };
        foreach (var (key, value) in settings)
        {
            all[key] = value;
        }

        return CatalogueHost.Create(all);
    }

    /// <summary>Reads every path from one address, as many at once as a browser does.</summary>
    private async Task<IReadOnlyCollection<int>> StatusesAsync(string[] paths, string address)
    {
        var statuses = new ConcurrentBag<int>();
        await Parallel.ForEachAsync(
            paths,
            new ParallelOptions { MaxDegreeOfParallelism = 6 },
            async (path, _) => statuses.Add(await StatusAsync(seeded, path, address)));
        return statuses;
    }

    private static async Task<int> StatusAsync(
        CatalogueHost host,
        string path,
        string address,
        string? forwardedFor = null,
        string? person = null)
    {
        return (await SendAsync(host, path, address, forwardedFor, person)).Response.StatusCode;
    }

    /// <summary>Sends a read over a connection from an address, and reads its answer to the end.</summary>
    private static async Task<HttpContext> SendAsync(
        CatalogueHost host,
        string path,
        string address,
        string? forwardedFor = null,
        string? person = null)
    {
        var uri = new Uri(new Uri("https://localhost"), path);
        var answer = await host.Factory.Server.SendAsync(context =>
        {
            context.Request.Method = HttpMethods.Get;
            context.Request.Scheme = uri.Scheme;
            context.Request.Host = new HostString(uri.Host);
            context.Request.Path = uri.AbsolutePath;
            context.Request.QueryString = new QueryString(uri.Query);
            context.Connection.RemoteIpAddress = IPAddress.Parse(address);
            if (forwardedFor is not null)
            {
                context.Request.Headers["X-Forwarded-For"] = forwardedFor;
            }

            if (person is not null)
            {
                context.Request.Headers[CatalogueSignIn.PersonHeader] = person;
            }
        });
        await answer.Response.Body.CopyToAsync(Stream.Null);
        return answer;
    }
}
