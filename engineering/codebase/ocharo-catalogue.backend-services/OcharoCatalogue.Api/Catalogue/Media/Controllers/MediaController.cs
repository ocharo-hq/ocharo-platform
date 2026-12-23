using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Api.Catalogue.Core.Mappers;
using OcharoCatalogue.Application.Catalogue.Media.Models;
using OcharoCatalogue.Application.Catalogue.Media.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;
using WoD.Sdk.Beta.Be.Web.SecureHeaders;

namespace OcharoCatalogue.Api.Catalogue.Media.Controllers;

/// <summary>Exposes stored product images over HTTP.</summary>
/// <remarks>Anyone may read public media; private media and every <c>content</c> read need a member.</remarks>
[ApiController]
[Route("api/catalogue/media")]
public sealed class MediaController(ISender sender) : ControllerBase
{
    /// <summary>Gets an original image by its SHA-256.</summary>
    /// <param name="sha256">The image's SHA-256.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{sha256}")]
    [HttpHead("{sha256}")]
    [AllowAnonymous]
    [AllowCrossOriginEmbedding]
    public async Task<IActionResult> GetById(string sha256, CancellationToken ct)
    {
        var result = await sender.SendAsync(new MediaGetQuery { Sha256 = sha256, Preview = false }, ct);
        Response.Headers.CacheControl = "no-store";

        return result.Match<IActionResult>(
            ok => Serve(ok.Data, false),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets an image's web preview by its SHA-256.</summary>
    /// <param name="sha256">The image's SHA-256.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{sha256}/preview")]
    [HttpHead("{sha256}/preview")]
    [AllowAnonymous]
    [AllowCrossOriginEmbedding]
    public async Task<IActionResult> GetPreviewById(string sha256, CancellationToken ct)
    {
        var result = await sender.SendAsync(new MediaGetQuery { Sha256 = sha256, Preview = true }, ct);
        Response.Headers.CacheControl = "no-store";

        return result.Match<IActionResult>(
            ok => Serve(ok.Data, true),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets an original image's bytes from this origin, never a redirect.</summary>
    /// <param name="sha256">The image's SHA-256.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{sha256}/content")]
    [HttpHead("{sha256}/content")]
    public async Task<IActionResult> GetContentById(string sha256, CancellationToken ct)
    {
        var result = await sender.SendAsync(new MediaContentGetQuery { Sha256 = sha256 }, ct);

        return result.Match<IActionResult>(
            ok => ServeContent(ok.Data),
            fail => this.ToProblem(fail.Error));
    }

    private FileStreamResult ServeContent(MediaFile file)
    {
        Response.Headers.CacheControl = "private";
        return File(
            file.Content,
            file.ContentType,
            null,
            EntityTagMapper.ToEntityTag(file.Sha256),
            true);
    }

    private IActionResult Serve(MediaDelivery delivery, bool preview)
    {
        // Visibility changes after a withdrawal or review, so every read asks this route again.
        Response.Headers.CacheControl = delivery.IsPublic ? "public, no-cache" : "private, no-store";
        var opened = delivery.Content;
        if (opened.Location is { } location)
        {
            return Redirect(location.AbsoluteUri);
        }

        return File(
            opened.Content!,
            opened.ContentType,
            null,
            EntityTagMapper.ToEntityTag(opened.Record.Sha256, preview),
            true);
    }
}
