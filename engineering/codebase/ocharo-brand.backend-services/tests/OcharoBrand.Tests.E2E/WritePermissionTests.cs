using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using OcharoBrand.Api.Access;

namespace OcharoBrand.Tests.E2E;

/// <summary>B1: every write route says which permission it needs, as endpoint metadata.</summary>
public sealed class WritePermissionTests
{
    [Fact]
    public async Task WriteRoutes_ShouldDeclareTheirPermission_WhenMapped()
    {
        await using var host = BrandHost.Create(new Dictionary<string, string?>());
        using var boot = BrandTestIdentity.Anonymous(host.Factory);

        var writes = host.Factory.Services.GetServices<EndpointDataSource>().SelectMany(source => source.Endpoints).OfType<RouteEndpoint>()
            .Where(route => route.RoutePattern.RawText is { } path && path.TrimStart('/').StartsWith("api/", StringComparison.Ordinal)
                && !path.TrimStart('/').StartsWith("api/identity", StringComparison.Ordinal))
            .SelectMany(route => (route.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? []).Where(BrandAccess.IsUnsafe)
                .Select(method => (Route: $"{method} {route.RoutePattern.RawText}", route.Metadata.GetMetadata<RequiresBrandPermissionAttribute>()?.Permission)))
            .Distinct().ToList();

        writes.Where(write => write.Permission is null).Should().BeEmpty();
        writes.Where(write => write.Permission == BrandPermissionConstants.Approve).Select(write => write.Route).Should().BeEquivalentTo(
            "POST api/brand/publish", "POST api/brand/appearances", "POST api/brand/appearances/{id}/cancel");
        writes.Where(write => write.Permission == BrandPermissionConstants.Edit).Select(write => write.Route).Should().BeEquivalentTo(
            "PUT api/brand/identity", "POST api/brand/logos/{slot}", "POST api/brand/logos/{slot}/current", "POST api/brand/logos/versions/{id}/status");
    }
}
