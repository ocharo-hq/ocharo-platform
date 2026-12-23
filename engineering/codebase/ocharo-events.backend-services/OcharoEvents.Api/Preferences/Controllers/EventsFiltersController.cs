using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoEvents.Api.Access.Filters;
using OcharoEvents.Api.Preferences.Mappers;
using OcharoEvents.Api.Preferences.Models;
using OcharoEvents.Application.Preferences.Commands;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoEvents.Api.Preferences.Controllers;

/// <summary>Exposes the signed-in person's saved Events filters over HTTP.</summary>
/// <remarks>The route and its access rules are described in <c>Preferences/Preferences.md</c>.</remarks>
[ApiController]
[Route("api/organizations/{organizationId:guid}/me/events-filters")]
[Authorize]
[OrganizationAccess]
public sealed class EventsFiltersController(ISender sender) : ControllerBase
{
    /// <summary>Gets the person's saved filters: 200 with null data and revision 0 when nothing is saved.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>200 with the saved filters or null data, or a problem.</returns>
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var query = new GetEventsFiltersQuery(OrganizationAccessFilter.GetAccess(HttpContext));
        var result = await sender.SendAsync(query, cancellationToken);

        return result.Match<IActionResult>(
            success => Ok(Envelope(success.Data.Filters)),
            failure => this.ToProblem(failure.Error));
    }

    /// <summary>Replaces the person's saved filters with the body's, over the revision it names, if any.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>200 with what was saved; 400 for a broken body; 409 with the current set on a stale revision.</returns>
    [HttpPut]
    public async Task<IActionResult> Put(CancellationToken cancellationToken)
    {
        var body = await ReadBodyAsync(cancellationToken);
        var command = new PutEventsFiltersCommand(OrganizationAccessFilter.GetAccess(HttpContext), body);
        var result = await sender.SendAsync(command, cancellationToken);

        var answer = result.Match<IActionResult>(
            success => Ok(Envelope(success.Data)),
            failure => this.ToProblem(failure.Error));
        if (answer is ObjectResult { Value: ProblemDetails { Status: StatusCodes.Status409Conflict } refusal })
            await AddCurrentAsync(refusal, cancellationToken);
        return answer;
    }

    /// <summary>Deletes the person's saved filters; deleting nothing answers 204 as well.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>204, or a problem.</returns>
    [HttpDelete]
    public async Task<IActionResult> Delete(CancellationToken cancellationToken)
    {
        var command = new DeleteEventsFiltersCommand(OrganizationAccessFilter.GetAccess(HttpContext));
        var result = await sender.SendAsync(command, cancellationToken);

        return result.Match<IActionResult>(NoContent, failure => this.ToProblem(failure.Error));
    }

    /// <summary>Reads the body only as far as it takes to tell that it is over the limit.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The bytes read.</returns>
    private async Task<ReadOnlyMemory<byte>> ReadBodyAsync(CancellationToken cancellationToken)
    {
        using var body = new MemoryStream();
        var chunk = new byte[4 * 1024];
        while (body.Length <= EventsFiltersConstants.MaxBodyBytes)
        {
            var read = await Request.Body.ReadAsync(chunk, cancellationToken);
            if (read == 0)
                break;
            body.Write(chunk, 0, read);
        }

        return body.ToArray();
    }

    /// <summary>Adds the current set and its revision to the refusal of a stale save.</summary>
    /// <param name="refusal">The problem the answer carries.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    private async Task AddCurrentAsync(ProblemDetails refusal, CancellationToken cancellationToken)
    {
        var query = new GetEventsFiltersQuery(OrganizationAccessFilter.GetAccess(HttpContext));
        var result = await sender.SendAsync(query, cancellationToken);
        var current = result.Match<SavedEventsFiltersEnvelopeDto?>(success => Envelope(success.Data.Filters), _ => null);
        if (current is null)
            return;
        refusal.Extensions["data"] = current.Data;
        refusal.Extensions["revision"] = current.Revision;
    }

    /// <summary>Wraps saved filters, or none, in the answer's envelope.</summary>
    /// <param name="saved">The saved filters, or null.</param>
    /// <returns>The envelope.</returns>
    private static SavedEventsFiltersEnvelopeDto Envelope(SavedEventsFiltersModel? saved) => new()
    {
        Data = saved is null ? null : SavedEventsFiltersMapper.Map(saved),
        Revision = saved?.Revision ?? 0,
    };
}
