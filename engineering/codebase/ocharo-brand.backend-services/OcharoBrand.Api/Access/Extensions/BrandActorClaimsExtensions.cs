using System.Security.Claims;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Domain.Brand;

namespace OcharoBrand.Api.Access.Extensions;

/// <summary>Provides the person a change is recorded under.</summary>
public static class BrandActorClaimsExtensions
{
    /// <summary>Gets the person by Identity's <c>sub</c> and display name; never an email or a phone.</summary>
    public static BrandActor? ToBrandActor(this ClaimsPrincipal user)
    {
        if ((user.FindFirstValue("sub") ?? user.FindFirstValue(ClaimTypes.NameIdentifier)) is not { Length: > 0 } subject)
            return null;
        var name = (user.FindFirstValue("name") ?? user.FindFirstValue(ClaimTypes.Name))?.Trim();
        if (name?.Length > BrandActorConstants.MaxNameLength) name = name[..BrandActorConstants.MaxNameLength];
        return new BrandActor(subject, string.IsNullOrEmpty(name) ? null : name);
    }
}
