using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;

namespace OcharoCatalogue.Tests.BrowserHost;

/// <summary>Gives a person the test sign-in admits the session reference the BFF's cookie would carry.</summary>
/// <remarks>Described in <c>OcharoCatalogue.Tests.BrowserHost.md</c>.</remarks>
internal sealed class SessionAuthenticationService(
    IAuthenticationSchemeProvider schemes,
    IAuthenticationHandlerProvider handlers,
    IClaimsTransformation transform,
    IOptions<AuthenticationOptions> options)
    : AuthenticationService(schemes, handlers, transform, options)
{
    // The ticket items the Identity client reads its session reference from.
    private const string SessionIdItem = ".bff.sid";
    private const string ReferenceItem = ".bff.ref";

    /// <inheritdoc />
    public override async Task<AuthenticateResult> AuthenticateAsync(HttpContext context, string? scheme)
    {
        var result = await base.AuthenticateAsync(context, scheme);
        if (result.Principal?.FindFirst("sub")?.Value is { } person && result.Properties is { } properties)
        {
            properties.Items[SessionIdItem] = person;
            properties.Items[ReferenceItem] = person;
            properties.ExpiresUtc = DateTimeOffset.UtcNow.AddHours(8);
        }

        return result;
    }
}
