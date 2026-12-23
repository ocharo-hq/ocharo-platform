using Microsoft.AspNetCore.Mvc;
using OcharoBrand.Api.Access;
using OcharoBrand.Api.Access.Extensions;
using OcharoBrand.Api.Brand.Requests;
using OcharoBrand.Application.Brand.Commands;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Result;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoBrand.Api.Brand.Controllers;

/// <summary>Exposes the brand draft, its logos, releases, appearances and consumers over HTTP.</summary>
/// <remarks>Every write declares its permission; one that can reach consumers needs approval.</remarks>
[ApiController]
[Route("api/brand")]
public sealed class BrandsController(ISender sender) : ControllerBase
{
    /// <summary>Gets the draft with its logo versions and unpublished changes.</summary>
    [HttpGet("draft")]
    public async Task<IActionResult> Draft(CancellationToken ct)
    {
        return this.ToActionResult(await sender.SendAsync(new DraftGetQuery(), ct));
    }

    /// <summary>Saves the draft's identity at the revision the editor opened.</summary>
    [HttpPut("identity")]
    [RequiresBrandPermission(BrandPermissionConstants.Edit)]
    public async Task<IActionResult> SaveIdentity(SaveIdentityApiRequest request, CancellationToken ct)
    {
        var command = new IdentitySaveCommand
        {
            ExpectedRevision = request.ExpectedRevision, Identity = request.Identity, Actor = User.ToBrandActor(),
        };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Uploads a logo file as a new version of <paramref name="slot"/>.</summary>
    [HttpPost("logos/{slot}")]
    [RequiresBrandPermission(BrandPermissionConstants.Edit)]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> Upload(
        string slot,
        [FromForm] IFormFile file,
        [FromForm] string? note,
        CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer, ct);
        var command = new LogoUploadCommand { Slot = slot, Bytes = buffer.ToArray(), FileName = file.FileName, Note = note };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Points <paramref name="slot"/> of the draft at one of its versions.</summary>
    [HttpPost("logos/{slot}/current")]
    [RequiresBrandPermission(BrandPermissionConstants.Edit)]
    public async Task<IActionResult> SetCurrent(
        string slot,
        SetCurrentLogoApiRequest request,
        CancellationToken ct)
    {
        var command = new LogoCurrentSetCommand
        {
            Slot = slot, ExpectedRevision = request.ExpectedRevision, VersionId = request.VersionId, Actor = User.ToBrandActor(),
        };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Marks a logo version draft or approved; approving needs <c>brand:approve</c>.</summary>
    [HttpPost("logos/versions/{id}/status")]
    [RequiresBrandPermission(BrandPermissionConstants.Edit)]
    [RequiresApprovalToApproveLogo]
    public async Task<IActionResult> SetStatus(
        string id,
        SetLogoStatusApiRequest request,
        CancellationToken ct)
    {
        var command = new LogoStatusSetCommand { VersionId = id, Status = request.Status, Actor = User.ToBrandActor() };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Gets 50 saved draft revisions, newest first, from below <paramref name="before"/> when given.</summary>
    [HttpGet("history")]
    public async Task<IActionResult> History([FromQuery] int? before, CancellationToken ct)
    {
        return this.ToActionResult(await sender.SendAsync(new RevisionGetAllQuery { Before = before }, ct));
    }

    /// <summary>Publishes the draft as the next release.</summary>
    [HttpPost("publish")]
    [RequiresBrandPermission(BrandPermissionConstants.Approve)]
    public async Task<IActionResult> Publish(PublishReleaseApiRequest request, CancellationToken ct)
    {
        var command = new ReleasePublishCommand
        {
            ExpectedRevision = request.ExpectedRevision, Note = request.Note, Actor = User.ToBrandActor(),
        };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Gets 50 releases, newest first, from below <paramref name="before"/> when given.</summary>
    [HttpGet("releases")]
    public async Task<IActionResult> Releases([FromQuery] int? before, CancellationToken ct)
    {
        return this.ToActionResult(await sender.SendAsync(new ReleaseGetAllQuery { Before = before }, ct));
    }

    /// <summary>Gets every appearance, latest start first.</summary>
    [HttpGet("appearances")]
    public async Task<IActionResult> Appearances(CancellationToken ct)
    {
        return this.ToActionResult(await sender.SendAsync(new AppearanceGetAllQuery(), ct));
    }

    /// <summary>Schedules an appearance, or changes a scheduled one from the revision its editor opened.</summary>
    [HttpPost("appearances")]
    [RequiresBrandPermission(BrandPermissionConstants.Approve)]
    public async Task<IActionResult> SaveAppearance(SaveAppearanceApiRequest request, CancellationToken ct)
    {
        var command = request.ToCommand(User.ToBrandActor());

        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Cancels a scheduled appearance from the revision its editor opened.</summary>
    [HttpPost("appearances/{id}/cancel")]
    [RequiresBrandPermission(BrandPermissionConstants.Approve)]
    public async Task<IActionResult> CancelAppearance(
        string id,
        CancelAppearanceApiRequest request,
        CancellationToken ct)
    {
        var command = new AppearanceCancelCommand { Id = id, ExpectedRevision = request.ExpectedRevision, Actor = User.ToBrandActor() };
        return this.ToActionResult(await sender.SendAsync(command, ct));
    }

    /// <summary>Gets every app that read the public brand.</summary>
    [HttpGet("consumers")]
    public async Task<IActionResult> Consumers(CancellationToken ct)
    {
        return this.ToActionResult(await sender.SendAsync(new ConsumerGetAllQuery(), ct));
    }

    /// <summary>Any stored file, drafts included (members only; public media serves disclosed files only).</summary>
    [HttpGet("media/{sha256}")]
    public async Task<IActionResult> Media(string sha256, CancellationToken ct)
    {
        return Serve(await sender.SendAsync(new MediaOpenQuery { Sha256 = sha256 }, ct));
    }

    /// <summary>The WebP preview of any stored file.</summary>
    [HttpGet("media/{sha256}/preview")]
    public async Task<IActionResult> MediaPreview(string sha256, CancellationToken ct)
    {
        return Serve(await sender.SendAsync(new MediaOpenQuery { Sha256 = sha256, Preview = true }, ct));
    }

    /// <summary>Serves a file privately: a Files link redirects for 5 minutes, local bytes stay cached a year.</summary>
    private IActionResult Serve(AppResult<MediaContent> result)
    {
        return result.Match<IActionResult>(
            success =>
            {
                if (success.Data.Location is { } location)
                {
                    Response.Headers.CacheControl = $"private, max-age={MediaContent.RedirectMaxAgeSeconds}";
                    return Redirect(location.AbsoluteUri);
                }
                Response.Headers.CacheControl = "private, max-age=31536000, immutable";
                return File(success.Data.Content!, success.Data.ContentType);
            },
            failure => this.ToProblem(failure.Error));
    }
}
