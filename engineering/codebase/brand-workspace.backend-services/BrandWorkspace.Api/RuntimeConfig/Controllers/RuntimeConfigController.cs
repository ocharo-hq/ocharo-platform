using BrandWorkspace.Application.RuntimeConfig.Queries;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;
using BrandWorkspace.Api.RuntimeConfig.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace BrandWorkspace.Api.RuntimeConfig.Controllers;

/// <summary>Exposes public runtime settings over HTTP.</summary>
[ApiController]
[Route("api/runtime-config")]
public sealed class RuntimeConfigController(ISender sender) : ControllerBase
{
    /// <summary>Gets the public runtime settings.</summary>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<RuntimeConfigDto>> Get(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        var result = await sender.SendAsync(new GetRuntimeConfigQuery(), cancellationToken);

        return result.Match<ActionResult<RuntimeConfigDto>>(
            success => Ok(new RuntimeConfigDto
        {
            Desk = success.Data.Desk,
            Catalogue = success.Data.Catalogue,
            Studio = success.Data.Studio,
            Marketing = success.Data.Marketing,
            Editorial = success.Data.Editorial,
            Brand = success.Data.Brand,
            Atlas = success.Data.Atlas,
            Wear = success.Data.Wear,
            Blog = success.Data.Blog,
            Events = success.Data.Events,
        }),
            failure => this.ToProblem(failure.Error));
    }
}
