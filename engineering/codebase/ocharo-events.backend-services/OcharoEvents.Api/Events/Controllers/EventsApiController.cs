using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoEvents.Api.Access.Filters;
using OcharoEvents.Api.Events.Models;
using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Application.Events.Queries;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoEvents.Api.Events.Controllers;

/// <summary>Exposes the Events page's reads and writes: WoD Events' routes, mirrored per organization.</summary>
/// <remarks>Permissions and refusals are described in <c>Events/Events.md</c>.</remarks>
[ApiController]
[Route("api/organizations/{organizationId:guid}/events-api/api/events/v1")]
[Authorize]
[OrganizationAccess]
public sealed class EventsApiController(ISender sender) : ControllerBase
{
    /// <summary>Holds the calendar file's media type.</summary>
    private const string CalendarMediaType = "text/calendar; charset=utf-8";

    /// <summary>Holds how long a browser may reuse an image's redirect, within the signed link's life.</summary>
    private const int ImageRedirectMaxAgeSeconds = 60;

    /// <summary>Lists the catalog's published events with the organization's tracking.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="parameters">The page's filters, cursor and sort.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/tracking")]
    public async Task<IActionResult> ListTracking(
        string catalog,
        [FromQuery] TrackingQueryParameters parameters,
        CancellationToken cancellationToken)
    {
        var query = new ListTrackingQuery(catalog, parameters.ToQuery());

        return Answer(await sender.SendAsync(query, cancellationToken));
    }

    /// <summary>Counts what each filter chip of the tracking list would list, for the list's own query.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="parameters">The list's filters.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/tracking/facets")]
    public async Task<IActionResult> TrackingFacets(
        string catalog,
        [FromQuery] TrackingQueryParameters parameters,
        CancellationToken cancellationToken)
    {
        var query = new GetTrackingFacetsQuery(catalog, parameters.ToQuery());

        return Answer(await sender.SendAsync(query, cancellationToken));
    }

    /// <summary>Counts the organization's tracking per stage and lists the nearest open deadlines.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="parameters">The day and the deadline kinds.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/tracking/summary")]
    public async Task<IActionResult> TrackingSummary(
        string catalog,
        [FromQuery] TrackingSummaryQueryParameters parameters,
        CancellationToken cancellationToken)
    {
        var query = parameters.ToQuery(catalog);

        return Answer(await sender.SendAsync(query, cancellationToken));
    }

    /// <summary>Gets one event with the organization's tracking.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/tracking/{eventId:guid}")]
    public async Task<IActionResult> GetTracking(
        string catalog,
        Guid eventId,
        CancellationToken cancellationToken)
    {
        return Answer(await sender.SendAsync(new GetTrackedEventQuery(catalog, eventId), cancellationToken));
    }

    /// <summary>Starts or changes the organization's tracking of an event at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="spec">The tracking to store.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpPut("catalogs/{catalog}/tracking/{eventId:guid}")]
    public async Task<IActionResult> PutTracking(
        string catalog,
        Guid eventId,
        [FromBody] TrackingSpec spec,
        CancellationToken cancellationToken)
    {
        return RefuseUntracked() ?? Answer(await sender.SendAsync(
            new PutTrackingCommand(
                catalog,
                eventId,
                spec),
            cancellationToken));
    }

    /// <summary>Stops tracking an event at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="expectedRevision">The revision the page read; required.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpDelete("catalogs/{catalog}/tracking/{eventId:guid}")]
    public async Task<IActionResult> DeleteTracking(
        string catalog,
        Guid eventId,
        [FromQuery] int? expectedRevision,
        CancellationToken cancellationToken)
    {
        return RefuseUntracked() ?? Answer(await sender.SendAsync(
            new DeleteTrackingCommand(
                catalog,
                eventId,
                expectedRevision),
            cancellationToken));
    }

    /// <summary>Lists the stage changes of the organization's tracking of an event, oldest first.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/tracking/{eventId:guid}/history")]
    public async Task<IActionResult> TrackingHistory(
        string catalog,
        Guid eventId,
        CancellationToken cancellationToken)
    {
        return Answer(await sender.SendAsync(new GetTrackingHistoryQuery(catalog, eventId), cancellationToken));
    }

    /// <summary>Gets one event of the catalog.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The event.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/events/{id:guid}")]
    public async Task<IActionResult> GetEvent(
        string catalog,
        Guid id,
        CancellationToken cancellationToken)
    {
        return Answer(await sender.SendAsync(new GetEventQuery(catalog, id), cancellationToken));
    }

    /// <summary>Redirects to an event's image: SCFD's copy by a signed Files URL, else its source link.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The event.</param>
    /// <param name="index">The image's position in the event's <c>facts.images</c>.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>302, or a problem.</returns>
    [HttpGet("catalogs/{catalog}/events/{id:guid}/images/{index:int}")]
    public async Task<IActionResult> GetEventImage(
        string catalog,
        Guid id,
        int index,
        CancellationToken cancellationToken)
    {
        var result = await sender.SendAsync(
            new GetEventImageQuery(
                OrganizationAccessFilter.GetAccess(HttpContext).OrganizationId,
                catalog,
                id,
                index),
            cancellationToken);

        return result.Match<IActionResult>(success =>
        {
            // Keep cached redirects within the lifetime of the signed link.
            Response.Headers.CacheControl = $"private, max-age={ImageRedirectMaxAgeSeconds}";

            return Redirect(success.Data.AbsoluteUri);
        }, failure => this.ToProblem(failure.Error));
    }

    /// <summary>Proposes an event, which Events publishes at once in Ocharo's private catalog (OE03).</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="spec">The proposed event.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpPost("catalogs/{catalog}/candidates")]
    public async Task<IActionResult> Propose(
        string catalog,
        [FromBody] EventSpec spec,
        CancellationToken cancellationToken)
    {
        return RefuseUntracked() ?? Answer(
            await sender.SendAsync(new ProposeEventCommand(catalog, spec), cancellationToken),
            StatusCodes.Status201Created);
    }

    /// <summary>Gets the organization's workflow: its stages, default stage and custom fields.</summary>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("workflow")]
    public async Task<IActionResult> GetWorkflow(CancellationToken cancellationToken)
    {
        return Answer(await sender.SendAsync(new GetWorkflowQuery(), cancellationToken));
    }

    /// <summary>Writes the organization's workflow, for an admin's own edit; no page calls it.</summary>
    /// <param name="spec">The workflow to store.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpPut("workflow")]
    public async Task<IActionResult> PutWorkflow([FromBody] WorkflowSpec spec, CancellationToken cancellationToken)
    {
        return OrganizationAccessFilter.GetAccess(HttpContext).CanAdmin
            ? Answer(await sender.SendAsync(new PutWorkflowCommand(spec), cancellationToken))
            : this.ToProblem(OcharoEventsErrors.Forbidden("Only the organization's admins change its event stages."));
    }

    /// <summary>Exports the catalog's published events the filters select as an iCalendar file, no envelope.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="parameters">The events to export.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The file, or a problem.</returns>
    [HttpGet("catalogs/{catalog}/events.ics")]
    public async Task<IActionResult> ExportCalendar(
        string catalog,
        [FromQuery] EventQueryParameters parameters,
        CancellationToken cancellationToken)
    {
        var query = new ExportCalendarQuery(catalog, parameters.ToQuery());

        var result = await sender.SendAsync(query, cancellationToken);

        return result.Match<IActionResult>(
            success => File(
                Encoding.UTF8.GetBytes(success.Data.Content),
                CalendarMediaType,
                success.Data.FileName),
            failure => this.ToProblem(failure.Error));
    }

    /// <summary>Gets how fresh the catalog's intake is, to tell a quiet week from a stalled pull.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    [HttpGet("catalogs/{catalog}/freshness")]
    public async Task<IActionResult> Freshness(string catalog, CancellationToken cancellationToken)
    {
        return Answer(await sender.SendAsync(new GetIntakeFreshnessQuery(catalog), cancellationToken));
    }

    /// <summary>Refuses a tracking write or a proposal by a person without <c>events:track</c>.</summary>
    /// <returns>The 403 problem; null when the person may track.</returns>
    private IActionResult? RefuseUntracked() =>
        OrganizationAccessFilter.GetAccess(HttpContext).CanTrack
            ? null
            : this.ToProblem(OcharoEventsErrors.Forbidden("An editor or owner role is required."));

    /// <summary>Answers the call in the SDK envelope, or its failure as a problem.</summary>
    /// <param name="result">The dispatched call's answer.</param>
    /// <param name="status">The status of a success.</param>
    /// <returns>Events' answer in the SDK envelope, or its failure as a problem.</returns>
    private IActionResult Answer<T>(AppResult<T> result, int status = StatusCodes.Status200OK) where T : notnull
    {
        return result.Match<IActionResult>(
            success => StatusCode(status, ApiResponse<T>.Ok(success.Data)),
            failure => this.ToProblem(failure.Error));
    }
}
