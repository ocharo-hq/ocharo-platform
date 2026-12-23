using OcharoEvents.Application.RuntimeConfig.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoEvents.Api.RuntimeConfig.Models;

namespace OcharoEvents.Api.RuntimeConfig.Controllers;

/// <summary>Exposes public runtime settings over HTTP.</summary>
[ApiController]
[Route("api/runtime-config")]
public sealed class RuntimeConfigController(ISender sender) : ControllerBase
{
    /// <summary>Gets the public runtime settings.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The configured addresses, or a problem.</returns>
    [HttpGet]
    [AllowAnonymous]
    public async Task<ActionResult<RuntimeConfigDto>> Get(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        var result = await sender.SendAsync(new GetRuntimeConfigQuery(), cancellationToken);

        return result.Match<ActionResult<RuntimeConfigDto>>(
            success => Ok(new RuntimeConfigDto
        {
            DeskUrl = success.Data.DeskUrl,
            CatalogueUrl = success.Data.CatalogueUrl,
            StudioUrl = success.Data.StudioUrl,
            MarketingUrl = success.Data.MarketingUrl,
            EditorialUrl = success.Data.EditorialUrl,
            BrandUrl = success.Data.BrandUrl,
            AtlasUrl = success.Data.AtlasUrl,
            WearUrl = success.Data.WearUrl,
            BlogUrl = success.Data.BlogUrl,
            EventsUrl = success.Data.EventsUrl,
        }),
            failure => this.ToProblem(failure.Error));
    }
}
