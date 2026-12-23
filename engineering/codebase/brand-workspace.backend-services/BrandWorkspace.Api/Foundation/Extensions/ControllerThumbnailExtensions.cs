using BrandWorkspace.Application.Files.Constants;
using BrandWorkspace.Application.Files.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace BrandWorkspace.Api.Foundation.Extensions;

/// <summary>Answers thumbnails, which a member's browser may keep.</summary>
public static class ControllerThumbnailExtensions
{
    /// <summary>Holds how long a browser keeps a thumbnail's bytes, which never change under their address.</summary>
    private static readonly TimeSpan BytesAge = TimeSpan.FromDays(1);

    /// <summary>Holds how long a browser keeps a redirect: less than its Files link lives.</summary>
    private static readonly TimeSpan RedirectAge = DeskFiles.LinkLifetime - TimeSpan.FromMinutes(5);

    /// <summary>Answers a thumbnail, cached privately: a redirect to its Files variant, else its bytes.</summary>
    public static IActionResult Thumbnail(this ControllerBase controller, StoredContent content)
    {
        ArgumentNullException.ThrowIfNull(controller);
        ArgumentNullException.ThrowIfNull(content);
        controller.Response.Headers.XContentTypeOptions = "nosniff";
        controller.Response.GetTypedHeaders().CacheControl = new CacheControlHeaderValue
        {
            Private = true,
            MaxAge = content.Location is null ? BytesAge : RedirectAge,
        };
        return content.Location is { } location
            ? controller.Redirect(location.AbsoluteUri)
            : controller.File(content.Bytes!, content.ContentType);
    }
}
