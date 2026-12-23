using System.Net;
using AwesomeAssertions;
using BrandWorkspace.Api;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using WoD.Sdk.Beta.Be.Testing;
using WoD.Sdk.Beta.Be.Web.RateLimit;
using Xunit;

namespace BrandWorkspace.Tests.E2E;

/// <summary>The anonymous public routes are limited per client IP; every other route is not.</summary>
public sealed class PublicRateLimitTests(PreparationDatabaseFixture fixture) : IClassFixture<PreparationDatabaseFixture>
{
    private const string Catalogue = "/api/public/v1/brands/nobody/catalogue";

    [Fact]
    public async Task PublicRoutes_ShouldRefuseAnAddressOverItsLimit_AndServeAnotherOne()
    {
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["RateLimits:Policies:public:PermitLimit"] = "2" });
        using var client = DeskTestHost.CreateClient(factory);

        (await client.GetAsync(Catalogue)).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/public/v1/brands/nobody/media/{new string('0', 64)}")).StatusCode
            .Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync(Catalogue)).StatusCode.Should().Be(HttpStatusCode.TooManyRequests);

        (await StatusAsync(factory, "203.0.113.7")).Should().Be(StatusCodes.Status404NotFound);
        for (var request = 0; request < 3; request++)
        {
            (await client.GetAsync("/health")).StatusCode.Should().Be(HttpStatusCode.OK);
            (await client.GetAsync("/api/system/status")).StatusCode.Should().Be(HttpStatusCode.OK);
        }
    }

    [Fact]
    public async Task PublicRoutes_ShouldCountAnIpv6CallerByItsNetwork()
    {
        await using var factory = ConfiguredDeskHost.Create(
            fixture.ConnectionString,
            new() { ["RateLimits:Policies:public:PermitLimit"] = "2" });

        (await StatusAsync(factory, "2001:db8:0:1::1")).Should().Be(StatusCodes.Status404NotFound);
        (await StatusAsync(factory, "2001:db8:0:1:ffff::2")).Should().Be(StatusCodes.Status404NotFound);
        (await StatusAsync(factory, "2001:db8:0:1:aaaa:bbbb:cccc:dddd")).Should()
            .Be(StatusCodes.Status429TooManyRequests, "one home or phone holds a whole /64");
        (await StatusAsync(factory, "2001:db8:0:2::1")).Should().Be(StatusCodes.Status404NotFound);
        foreach (var mapped in new[] { "::ffff:203.0.113.8", "::ffff:203.0.113.9", "::ffff:203.0.113.10" })
            (await StatusAsync(factory, mapped)).Should()
                .Be(StatusCodes.Status404NotFound, "each is its own IPv4 caller");
    }

    [Fact]
    public async Task PublicRoutes_ShouldAllowSixHundredAMinute_UnlessConfigured()
    {
        await using var factory = ConfiguredDeskHost.Create(fixture.ConnectionString);

        var policy = factory.Services.GetRequiredService<IOptions<RateLimitSettings>>().Value.Policies["public"];

        policy.PermitLimit.Should().Be(600);
        policy.Window.Should().Be(TimeSpan.FromMinutes(1));
        policy.PartitionBy.Should().Be("Ip");
    }

    /// <summary>Asks for the public catalogue from an address and returns the status.</summary>
    private static async Task<int> StatusAsync(WebApiTestHost<ApiAssemblyMarker> factory, string address) =>
        (await factory.Server.SendAsync(context =>
        {
            context.Request.Method = "GET";
            context.Request.Scheme = "https";
            context.Request.Host = new HostString("localhost");
            context.Request.Path = Catalogue;
            context.Connection.RemoteIpAddress = IPAddress.Parse(address);
        })).Response.StatusCode;
}
