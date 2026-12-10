using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoEvents.Api.Access.Filters;
using OcharoEvents.Api.Preferences.Mappers;
using OcharoEvents.Api.Preferences.Models;
using OcharoEvents.Application.Preferences.Commands;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Queries;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoEvents.Api.Preferences.Controllers;

/// <summary>
/// Exposes the signed-in person's saved Events filters over HTTP.
/// </summary>
/// <remarks>The route is <c>api/organizations/{organizationId}/me/events-filters</c>: the person the session names, within
/// the session's own organization, as the Events routes are (the session's organization equals the route's and holds
/// <c>events:read</c>, else 404; no session 401). A person reads and writes only their own row, so no further permission is
/// needed. Every answer is <c>no-store</c> through the organization routes' pipeline.</remarks>
[ApiController]
[Route("api/organizations/{organizationId:guid}/me/events-filters")]
[Authorize]
[OrganizationAccess]
public sealed class EventsFiltersController(ISender sender) : ControllerBase
{
    /// <summary>Gets the person's saved filters: 200 with <c>{ "data": null }</c> when nothing is saved.</summary>
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var query = new GetEventsFiltersQuery(OrganizationAccessFilter.GetAccess(HttpContext));
        var result = await sender.SendAsync(query, cancellationToken);

        return result.Match<IActionResult>(
            success => Ok(Envelope(success.Data.Filters)),
            failure => this.ToProblem(failure.Error));
    }

    /// <summary>Replaces the person's saved filters with the body's, the last write winning, and answers what was saved. The
    /// body, at most 8 KB, is read here and checked by the service: a body that breaks its rules answers 400 as a problem.</summary>
    [HttpPut]
    public async Task<IActionResult> Put(CancellationToken cancellationToken)
    {
        // One byte past the limit is enough to tell a body that is too large, without reading what is beyond it.
        var buffer = new byte[EventsFiltersConstants.MaxBodyBytes + 1];
        var length = 0;
        while (length < buffer.Length)
        {
            var read = await Request.Body.ReadAsync(buffer.AsMemory(length), cancellationToken);
            if (read == 0)
                break;
            length += read;
        }

        var command = new PutEventsFiltersCommand(OrganizationAccessFilter.GetAccess(HttpContext), buffer.AsMemory(0, length));
        var result = await sender.SendAsync(command, cancellationToken);

        return result.Match<IActionResult>(
            success => Ok(Envelope(success.Data)),
            failure => this.ToProblem(failure.Error));
    }

    /// <summary>Deletes the person's saved filters; deleting nothing answers 204 as well.</summary>
    [HttpDelete]
    public async Task<IActionResult> Delete(CancellationToken cancellationToken)
    {
        var command = new DeleteEventsFiltersCommand(OrganizationAccessFilter.GetAccess(HttpContext));
        var result = await sender.SendAsync(command, cancellationToken);

        return result.Match<IActionResult>(NoContent, failure => this.ToProblem(failure.Error));
    }

    /// <summary>Wraps saved filters, or none, in the answer's envelope.</summary>
    private static SavedEventsFiltersEnvelopeDto Envelope(SavedEventsFiltersModel? saved) =>
        new() { Data = saved is null ? null : SavedEventsFiltersMapper.Map(saved) };
}
