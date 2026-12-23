using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Application.Catalogue.Collections.Models;
using OcharoCatalogue.Application.Catalogue.Collections.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoCatalogue.Api.Catalogue.Collections.Controllers;

/// <summary>Exposes the deleted product collections over HTTP.</summary>
[ApiController]
[Route("api/catalogue/deleted-collections")]
public sealed class DeletedCollectionsController(ISender sender) : ControllerBase
{
    /// <summary>Gets every deleted collection with who deleted it, the latest deletion first.</summary>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken ct)
    {
        var result = await sender.SendAsync(new DeletedCollectionGetAllQuery(), ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<IReadOnlyList<DeletedCollection>>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }
}
