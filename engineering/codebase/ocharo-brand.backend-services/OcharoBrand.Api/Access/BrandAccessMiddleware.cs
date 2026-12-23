using System.Security.Claims;
using Microsoft.Extensions.Options;
using OcharoBrand.Api.Access.Extensions;
using OcharoBrand.Application.Brand.Errors;
using WoD.Sdk.Beta.Be.Identity.Core.Organizations;

namespace OcharoBrand.Api.Access;

/// <summary>Admits to the private API only the bound organization's members, each write by its permission.</summary>
public sealed class BrandAccessMiddleware(RequestDelegate next, IOptions<BrandAccessOptions> options)
{
    public Task InvokeAsync(HttpContext http)
    {
        var path = http.Request.Path;
        if (!path.StartsWithSegments("/api") || path.StartsWithSegments("/api/identity") || BrandAccess.IsPublic(http))
            return next(http);
        var user = http.User;
        if (user.Identity?.IsAuthenticated != true)
            return http.WriteProblemAsync(BrandErrors.SignInRequired());
        var organization = options.Value.OrganizationId;
        if (!Guid.TryParse(user.FindFirstValue(OrganizationClaimTypeConstants.Id), out var active) || active != organization
            || user.GetOrganizationRole(organization) is null)
            return http.WriteProblemAsync(BrandErrors.OrganizationAccessRequired());
        if (!BrandAccess.IsUnsafe(http.Request.Method))
            return next(http);
        if (!user.HasOrganizationPermission(organization, BrandPermissionConstants.Edit))
            return http.WriteProblemAsync(BrandErrors.EditPermissionRequired());
        var required = http.GetEndpoint()?.Metadata.GetMetadata<RequiresBrandPermissionAttribute>()?.Permission ?? BrandPermissionConstants.Approve;
        if (!user.HasOrganizationPermission(organization, required))
            return http.WriteProblemAsync(BrandErrors.ApprovalPermissionRequired());
        return next(http);
    }
}
