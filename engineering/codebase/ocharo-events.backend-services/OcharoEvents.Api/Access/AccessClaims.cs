using System.Security.Claims;

namespace OcharoEvents.Api.Access;

/// <summary>Reads the person the Identity instance names (<c>sub</c>).</summary>
public static class AccessClaims
{
    /// <summary>Holds the claim that names the signed-in person.</summary>
    public const string Subject = "sub";

    /// <summary>Gets the signed-in person's subject.</summary>
    /// <param name="principal">The signed-in person's claims.</param>
    /// <returns>The subject.</returns>
    /// <exception cref="InvalidOperationException">The principal carries no subject.</exception>
    public static string UserId(ClaimsPrincipal principal) =>
        principal.FindFirstValue(Subject) ?? throw new InvalidOperationException("Authenticated user id is missing.");
}
