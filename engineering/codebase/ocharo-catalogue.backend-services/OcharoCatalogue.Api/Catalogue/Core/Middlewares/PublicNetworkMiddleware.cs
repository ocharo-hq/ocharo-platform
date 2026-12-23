using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.RateLimiting;
using OcharoCatalogue.Api.Catalogue.Core.Trackers;
using OcharoCatalogue.Api.Configurations;

namespace OcharoCatalogue.Api.Catalogue.Core.Middlewares;

/// <summary>Gives a caller of the public routes the address the rate limiter counts it under.</summary>
/// <remarks>Runs after forwarded headers and routing; IPv4 and IPv4-mapped addresses stay whole.</remarks>
public sealed class PublicNetworkMiddleware(RequestDelegate next, PublicAddressTracker addresses)
{
    private const int NetworkByteCount = 8;

    /// <summary>Replaces the connection's address on a route under the public limit.</summary>
    /// <param name="context">The request.</param>
    public Task InvokeAsync(HttpContext context)
    {
        var limit = context.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>();
        if (limit?.PolicyName == HostConfiguration.PublicRateLimitPolicy
            && context.Connection.RemoteIpAddress is { } address)
        {
            context.Connection.RemoteIpAddress = addresses.Resolve(ToNetwork(address));
        }

        return next(context);
    }

    // One home or phone holds a whole /64.
    private static IPAddress ToNetwork(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetworkV6 || address.IsIPv4MappedToIPv6)
        {
            return address;
        }

        var network = address.GetAddressBytes();
        network.AsSpan(NetworkByteCount).Clear();
        return new IPAddress(network);
    }
}
