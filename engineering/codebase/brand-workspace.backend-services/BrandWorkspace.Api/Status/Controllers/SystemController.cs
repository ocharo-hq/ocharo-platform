using BrandWorkspace.Api.Foundation;
using BrandWorkspace.Application.Status.Queries;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace BrandWorkspace.Api.Status.Controllers;

/// <summary>Exposes system status over HTTP.</summary>
[ApiController]
[Route("api/system")]
public sealed class SystemController(ISender sender) : ControllerBase
{
    /// <summary>Reports service liveness.</summary>
    /// <param name="cancellationToken">Token to cancel the reads.</param>
    /// <returns>The service, its persistence, the worker's last heartbeat and the running informational version; a 503
    /// problem while the database or its schema is not ready.</returns>
    [HttpGet("status")]
    [AllowAnonymous]
    public async Task<IActionResult> Status(CancellationToken cancellationToken)
    {
        var result = await sender.SendAsync(new GetSystemStatusQuery(BuildIdentity.Version), cancellationToken);

        return result.Match<IActionResult>(
            success => Ok(success.Data),
            failure => failure.Error.Type == AppErrorType.ExternalUnavailable
                ? Problem(statusCode: StatusCodes.Status503ServiceUnavailable, title: SchemaReadinessHealthCheck.NotReady)
                : this.ToProblem(failure.Error));
    }
}
