using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

namespace OcharoBrand.Tests.E2E;

/// <summary>Who the public kit's limit counts as one visitor: a whole IPv6 /64, and each IPv4 address alone.</summary>
public sealed class PublicKitRateLimitTests
{
    private const string ConnectionHeader = "X-Test-Connection";
    private const string ForwardedHeader = "X-Forwarded-For";

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Kit_ShouldCountAnIPv6NetworkAsOneVisitor(bool throughProxy)
    {
        await using var brand = Brand(limit: 3);
        using var app = brand.Anonymous();
        Task<HttpStatusCode> Read(string visitor) => throughProxy
            ? ReadAsync(app, connection: "127.0.0.1", forwardedFor: visitor)
            : ReadAsync(app, connection: visitor);

        var answers = new List<HttpStatusCode>();
        foreach (var host in new[] { "::1", "::2", "::3", "::4", ":ffff:ffff:ffff:ffff" })
            answers.Add(await Read("2001:db8:1:2" + host));
        var neighbour = await Read("2001:db8:1:3::1");

        answers.Should().Equal(HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests);
        neighbour.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("203.0.113.1", "203.0.113.2")]
    [InlineData("::ffff:203.0.113.1", "::ffff:203.0.113.2")]
    public async Task Kit_ShouldCountEachIPv4AddressAlone(string first, string second)
    {
        await using var brand = Brand(limit: 1);
        using var app = brand.Anonymous();

        var answers = new[] { await ReadAsync(app, first), await ReadAsync(app, second), await ReadAsync(app, first) };

        answers.Should().Equal(HttpStatusCode.OK, HttpStatusCode.OK, HttpStatusCode.TooManyRequests);
    }

    private static SeededBrand Brand(int limit) => new(
        new() { ["RateLimits:Policies:public-kit:PermitLimit"] = $"{limit}" },
        services => services.AddSingleton<IStartupFilter, ConnectionAddress>());

    private static async Task<HttpStatusCode> ReadAsync(HttpClient app, string connection, string? forwardedFor = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/public/brand/tokens.css");
        request.Headers.Add(ConnectionHeader, connection);
        if (forwardedFor is not null) request.Headers.Add(ForwardedHeader, forwardedFor);
        using var response = await app.SendAsync(request);
        return response.StatusCode;
    }

    /// <summary>Gives a test request the address of its connection, which the test server leaves empty.</summary>
    private sealed class ConnectionAddress : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, follow) =>
            {
                if (IPAddress.TryParse(context.Request.Headers[ConnectionHeader], out var address))
                    context.Connection.RemoteIpAddress = address;
                return follow(context);
            });
            next(app);
        };
    }
}
