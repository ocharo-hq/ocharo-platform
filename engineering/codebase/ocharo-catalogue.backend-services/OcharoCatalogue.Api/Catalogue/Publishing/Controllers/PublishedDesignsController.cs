using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OcharoCatalogue.Api.Catalogue.Core.Mappers;
using OcharoCatalogue.Api.Catalogue.Publishing.Mappers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Queries;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.Contracts;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;
using WoD.Sdk.Beta.Be.Web.SecureHeaders;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Controllers;

/// <summary>Exposes published catalogue editions and their frozen artifacts over HTTP.</summary>
/// <remarks>An artifact held in WoD Files answers a redirect to a short-lived Files link.</remarks>
[ApiController]
[AllowAnonymous]
[Route("api/public/catalogue/editions")]
public sealed class PublishedDesignsController(ISender sender) : ControllerBase
{
    /// <summary>Gets the published editions of one language.</summary>
    /// <param name="locale">The editions' language; Uzbek when omitted.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] string? locale, CancellationToken ct)
    {
        var query = PublicCatalogueQueryMapping.ToEditionsQuery(locale);

        var result = await sender.SendAsync(query, ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<IReadOnlyList<PublishedEditionSummary>>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets one published edition, the current one or a pinned release.</summary>
    /// <param name="slug">The catalogue slug.</param>
    /// <param name="locale">The edition's language; the edition's own when omitted.</param>
    /// <param name="release">The pinned release; the current one when omitted.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{slug}")]
    public async Task<IActionResult> GetBySlug(
        string slug,
        [FromQuery] string? locale,
        [FromQuery] Guid? release,
        CancellationToken ct)
    {
        var query = PublicCatalogueQueryMapping.ToEditionQuery(slug, locale, release);
        var result = await sender.SendAsync(query, ct);

        return result.Match<IActionResult>(
            ok => Ok(ApiResponse<PublishedEdition>.Ok(ok.Data)),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets a published release's PDF or page image.</summary>
    /// <param name="slug">The catalogue slug.</param>
    /// <param name="asset">The artifact's name.</param>
    /// <param name="locale">The edition's language.</param>
    /// <param name="release">The release id.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{slug}/assets/{asset}")]
    [AllowCrossOriginEmbedding]
    public async Task<IActionResult> GetAsset(
        string slug,
        string asset,
        [FromQuery] string locale,
        [FromQuery] Guid release,
        CancellationToken ct)
    {
        var query = new EditionAssetGetQuery
        {
            Slug = slug,
            Locale = locale,
            ReleaseId = release,
            Asset = asset,
        };
        var result = await sender.SendAsync(query, ct);

        // Never cached, a redirect included: each request asks whether the release is still published.
        Response.Headers.CacheControl = "no-store";
        return result.Match<IActionResult>(
            ok => Serve(ok.Data, false),
            fail => this.ToProblem(fail.Error));
    }

    /// <summary>Gets the web preview of a published release's page image.</summary>
    /// <param name="slug">The catalogue slug.</param>
    /// <param name="asset">The page image's name.</param>
    /// <param name="locale">The edition's language.</param>
    /// <param name="release">The release id.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet("{slug}/assets/{asset}/preview")]
    [AllowCrossOriginEmbedding]
    public async Task<IActionResult> GetAssetPreview(
        string slug,
        string asset,
        [FromQuery] string locale,
        [FromQuery] Guid release,
        CancellationToken ct)
    {
        var query = new EditionAssetGetQuery
        {
            Slug = slug,
            Locale = locale,
            ReleaseId = release,
            Asset = asset,
            IsPreview = true,
        };
        var result = await sender.SendAsync(query, ct);

        Response.Headers.CacheControl = "no-store";
        return result.Match<IActionResult>(
            ok => Serve(ok.Data, true),
            fail => this.ToProblem(fail.Error));
    }

    private IActionResult Serve(CataloguePublicAsset asset, bool preview)
    {
        if (asset.Location is { } location)
        {
            return Redirect(location.AbsoluteUri);
        }

        // A preview is shown in place; only an original downloads under its name.
        var result = File(
            asset.Bytes!,
            asset.ContentType,
            null,
            EntityTagMapper.ToEntityTag(asset.Sha256, preview));
        result.FileDownloadName = preview ? null : asset.FileName;
        return result;
    }
}
