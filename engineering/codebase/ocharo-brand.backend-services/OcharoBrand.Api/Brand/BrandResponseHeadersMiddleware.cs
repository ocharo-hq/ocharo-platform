namespace OcharoBrand.Api.Brand;

/// <summary>Sets Brand's API response headers: <c>no-store</c> by default, open CORS on the public feed.</summary>
/// <remarks>Answers the public feed's preflight for <see cref="AppHeader"/> ahead of the session check.</remarks>
public sealed class BrandResponseHeadersMiddleware(RequestDelegate next)
{
    /// <summary>The header a reading app names itself in.</summary>
    public const string AppHeader = "X-Ocharo-App";

    /// <summary>How long a browser keeps the preflight's answer: a day.</summary>
    private const string PreflightMaxAgeSeconds = "86400";

    public Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        var headers = context.Response.Headers;
        if (!path.StartsWithSegments("/api/public"))
        {
            if (path.StartsWithSegments("/api")) headers.CacheControl = "no-store";
            return next(context);
        }

        headers.AccessControlAllowOrigin = "*";
        if (!HttpMethods.IsOptions(context.Request.Method))
            return next(context);

        headers.AccessControlAllowMethods = "GET, HEAD";
        headers.AccessControlAllowHeaders = AppHeader;
        headers.AccessControlMaxAge = PreflightMaxAgeSeconds;
        context.Response.StatusCode = StatusCodes.Status204NoContent;
        return Task.CompletedTask;
    }
}
