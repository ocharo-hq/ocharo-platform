namespace OcharoBrand.Api.Access;

/// <summary>Provides which requests Brand answers without a session, and which may change state.</summary>
public static class BrandAccess
{
    /// <summary>
    /// Whether a request is public: a read (GET, HEAD) of the kit every Ocharo app consumes (<c>/api/public</c>), the
    /// runtime config or the status route. Static files, <c>/health</c> and the SPA fallback are anonymous endpoints of
    /// their own; everything else under <c>/api</c> but the session routes needs a member's session.
    /// </summary>
    public static bool IsPublic(HttpContext http)
    {
        if (!HttpMethods.IsGet(http.Request.Method) && !HttpMethods.IsHead(http.Request.Method)) return false;
        var path = http.Request.Path;
        return path.StartsWithSegments("/api/public") || path == "/api/system/status" || path == "/api/runtime-config";
    }

    /// <summary>Whether a method may change state.</summary>
    public static bool IsUnsafe(string method) =>
        !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method) || HttpMethods.IsTrace(method));
}
