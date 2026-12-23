using OcharoEvents.Application.SystemStatus.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace OcharoEvents.Api.SystemStatus.Controllers;

/// <summary>Exposes system status over HTTP.</summary>
[ApiController]
[Route("api/system")]
public sealed class SystemController(ISender sender) : ControllerBase
{
    /// <summary>Reports service liveness.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The service's name, status and version.</returns>
    [HttpGet("status")]
    [AllowAnonymous]
    public async Task<IActionResult> Status(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        var result = await sender.SendAsync(new GetSystemStatusQuery(BuildIdentity.Version), cancellationToken);

        return result.Match<IActionResult>(success => Ok(success.Data), failure => this.ToProblem(failure.Error));
    }
}
