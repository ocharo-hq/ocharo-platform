using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoEvents.Api.Access.Filters;
using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Application.Events.Errors;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoEvents.Api.Delivery.Controllers;

/// <summary>Exposes the organization's Telegram delivery to its admins: WoD Events' digest routes, mirrored.</summary>
[ApiController]
[Route("api/organizations/{organizationId:guid}/delivery/api/events/v1/catalogs/{catalog}/digests")]
[Authorize]
[OrganizationAccess]
public sealed class DigestsController(ISender sender) : ControllerBase
{
    /// <summary>Lists the organization's digests.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpGet]
    public Task<IActionResult> List(string catalog, CancellationToken cancellationToken)
    {
        return AnswerAsync(new ListDigestsQuery(catalog), cancellationToken);
    }

    /// <summary>Gets one digest.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpGet("{id:guid}")]
    public Task<IActionResult> Get(
        string catalog,
        Guid id,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(new GetDigestQuery(catalog, id), cancellationToken);
    }

    /// <summary>Creates a digest.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="spec">The digest to store.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpPost]
    public Task<IActionResult> Create(
        string catalog,
        [FromBody] DigestSpec spec,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(
            new CreateDigestCommand(catalog, spec),
            cancellationToken,
            StatusCodes.Status201Created);
    }

    /// <summary>Replaces a digest at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="spec">The replacement.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpPut("{id:guid}")]
    public Task<IActionResult> Update(
        string catalog,
        Guid id,
        [FromBody] DigestSpec spec,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(
            new UpdateDigestCommand(
                catalog,
                id,
                spec),
            cancellationToken);
    }

    /// <summary>Deletes a digest and its run history.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="expectedRevision">The revision the page read; required.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpDelete("{id:guid}")]
    public Task<IActionResult> Delete(
        string catalog,
        Guid id,
        [FromQuery] int? expectedRevision,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(
            new DeleteDigestCommand(
                catalog,
                id,
                expectedRevision),
            cancellationToken);
    }

    /// <summary>Renders the digest now without sending.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpPost("{id:guid}/preview")]
    public Task<IActionResult> Preview(
        string catalog,
        Guid id,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(new PreviewDigestQuery(catalog, id), cancellationToken);
    }

    /// <summary>Sends the digest now to every recipient.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpPost("{id:guid}/send")]
    public Task<IActionResult> Send(
        string catalog,
        Guid id,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(new SendDigestCommand(catalog, id), cancellationToken);
    }

    /// <summary>Lists the digest's runs, newest first.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The digest.</param>
    /// <param name="cursor">The page's cursor.</param>
    /// <param name="limit">The page's size; Events' default when absent.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    [HttpGet("{id:guid}/runs")]
    public Task<IActionResult> Runs(
        string catalog,
        Guid id,
        [FromQuery] string? cursor,
        [FromQuery] int? limit,
        CancellationToken cancellationToken)
    {
        return AnswerAsync(
            new ListDigestRunsQuery(
                catalog,
                id,
                cursor,
                limit),
            cancellationToken);
    }

    /// <summary>Refuses a person without <c>events:admin</c>, then answers the call or its problem.</summary>
    /// <param name="request">The message to dispatch.</param>
    /// <param name="cancellationToken">The token that cancels the call.</param>
    /// <param name="status">The status of a success.</param>
    /// <returns>The answer in the SDK envelope, or a problem.</returns>
    private async Task<IActionResult> AnswerAsync<T>(
        IRequest<AppResult<T>> request,
        CancellationToken cancellationToken,
        int status = StatusCodes.Status200OK)
        where T : notnull
    {
        if (!OrganizationAccessFilter.GetAccess(HttpContext).CanAdmin)
        {
            return this.ToProblem(OcharoEventsErrors.Forbidden("Only the organization's admins set its Telegram delivery."));
        }

        var result = await sender.SendAsync(request, cancellationToken);

        return result.Match<IActionResult>(
            success => StatusCode(status, ApiResponse<T>.Ok(success.Data)),
            failure => this.ToProblem(failure.Error));
    }
}
