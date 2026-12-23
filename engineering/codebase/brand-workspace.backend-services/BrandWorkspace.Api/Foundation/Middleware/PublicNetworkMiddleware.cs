using System.Net;
using System.Net.Sockets;
using BrandWorkspace.Api.Configurations;
using Microsoft.AspNetCore.RateLimiting;

namespace BrandWorkspace.Api.Foundation.Middleware;

/// <summary>Cuts an IPv6 caller of the public routes to its /64 before the rate limiter counts it.</summary>
/// <remarks>Runs after forwarded headers and routing; IPv4 and IPv4-mapped addresses stay whole.</remarks>
public sealed class PublicNetworkMiddleware(RequestDelegate next)
{
    /// <summary>Holds the bytes of an IPv6 address that name its /64.</summary>
    private const int NetworkByteCount = 8;

    /// <summary>Replaces the connection's address on a route under the public limit.</summary>
    public Task InvokeAsync(HttpContext context)
    {
        var limit = context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>();
        if (limit?.PolicyName == HostConfiguration.PublicRateLimitPolicy
            && context.Connection.RemoteIpAddress is
            {
                AddressFamily: AddressFamily.InterNetworkV6,
                IsIPv4MappedToIPv6: false,
            } address)
        {
            var network = address.GetAddressBytes();
            network.AsSpan(NetworkByteCount).Clear();
            context.Connection.RemoteIpAddress = new IPAddress(network);
        }
        return next(context);
    }
}
