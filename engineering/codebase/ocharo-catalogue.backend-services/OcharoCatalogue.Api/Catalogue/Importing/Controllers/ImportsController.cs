using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Api.Catalogue.Importing.Requests;
using OcharoCatalogue.Application.Catalogue.Importing.Models;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoCatalogue.Api.Catalogue.Importing.Controllers;

/// <summary>Exposes workspace imports over HTTP.</summary>
[ApiController]
[Route("api/catalogue/import")]
public sealed class ImportsController(ISender sender) : ControllerBase
{
    /// <summary>Imports the workspace product records with their images.</summary>
    /// <param name="request">What the import updates and brings.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpPost("workspace")]
    public async Task<IActionResult> CreateWorkspace(ImportWorkspaceApiRequest request, CancellationToken ct)
    {
        var result = await sender.SendAsync(request.ToCommand(), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<ImportReport>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }
}
