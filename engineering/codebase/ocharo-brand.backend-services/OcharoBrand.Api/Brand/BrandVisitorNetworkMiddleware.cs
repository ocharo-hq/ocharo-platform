using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.RateLimiting;
using OcharoBrand.Api.Configurations;

namespace OcharoBrand.Api.Brand;

/// <summary>Cuts an IPv6 visitor of the public kit to its /64 before the rate limiter counts it.</summary>
/// <remarks>Runs after forwarded headers and before the limiter; IPv4 and IPv4-mapped addresses stay whole.</remarks>
public sealed class BrandVisitorNetworkMiddleware(RequestDelegate next)
{
    /// <summary>The bytes of an IPv6 address that name its /64.</summary>
    private const int NetworkByteCount = 8;

    /// <summary>Replaces the connection's address on a route under the public kit's limit.</summary>
    public Task InvokeAsync(HttpContext context)
    {
        var limit = context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>();
        if (limit?.PolicyName == HostConfiguration.PublicKitRateLimit
            && context.Connection.RemoteIpAddress is { AddressFamily: AddressFamily.InterNetworkV6, IsIPv4MappedToIPv6: false } address)
        {
            var network = address.GetAddressBytes();
            network.AsSpan(NetworkByteCount).Clear();
            context.Connection.RemoteIpAddress = new IPAddress(network);
        }

        return next(context);
    }
}
