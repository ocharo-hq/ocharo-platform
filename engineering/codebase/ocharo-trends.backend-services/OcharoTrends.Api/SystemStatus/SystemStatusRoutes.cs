using OcharoTrends.Application.SystemStatus.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoTrends.Api.SystemStatus;

/// <summary>Exposes system status over HTTP.</summary>
internal static class SystemStatusRoutes
{
    /// <summary>Maps the anonymous, uncached liveness and build report.</summary>
    internal static void MapStatus(this WebApplication app) =>
        app.MapGet("/api/system/status", async (HttpContext context, ISender sender, CancellationToken ct) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var result = await sender.SendAsync(new GetSystemStatusQuery(BuildIdentity.Version), ct);
            return result.Match<IResult>(success => Results.Ok(success.Data), failure => failure.Error.ToProblemResult());
        }).AllowAnonymous();
}
