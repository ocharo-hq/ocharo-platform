using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using OcharoCatalogue.Api.Catalogue.Publishing.Mappers;
using OcharoCatalogue.Api.Catalogue.Publishing.Serializers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Controllers;

/// <summary>Exposes the public catalogue feed over HTTP: what the live product release shows.</summary>
/// <remarks>It answers unenveloped, with null fields written (<see cref="PublicFeedJson"/>).</remarks>
[ApiController]
[AllowAnonymous]
[Route("api/public/catalogue")]
public sealed class PublicFeedsController(ISender sender) : ControllerBase
{
    /// <summary>Gets the released products and collections in one language.</summary>
    /// <param name="locale">The feed's language; Uzbek when omitted.</param>
    /// <param name="ct">The token that cancels the request.</param>
    [HttpGet]
    [HttpHead]
    public async Task<IActionResult> Get([FromQuery] string? locale, CancellationToken ct)
    {
        var query = PublicCatalogueQueryMapping.ToFeedQuery(locale);

        var result = await sender.SendAsync(query, ct);

        return result.Match(
            ok => Serve(ok.Data),
            fail => this.ToProblem(fail.Error));
    }

    private IActionResult Serve(PublicFeed feed)
    {
        // Another build may word the same release differently, so its number is part of the tag.
        var tag = new EntityTagHeaderValue(
            $"\"{feed.Version}-{feed.Catalogue.Locale}-{BuildIdentity.ProductVersion}\"");
        var headers = Response.GetTypedHeaders();
        headers.ETag = tag;
        headers.CacheControl = new CacheControlHeaderValue { Public = true, NoCache = true };
        return Request.GetTypedHeaders().IfNoneMatch.Any(known =>
            known.Equals(EntityTagHeaderValue.Any) || known.Compare(tag, false))
            ? StatusCode(StatusCodes.Status304NotModified)
            : new JsonResult(feed.Catalogue, PublicFeedJson.Options);
    }
}
