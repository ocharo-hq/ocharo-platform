using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.Options;
using OcharoBrand.Api.Brand.Requests;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Domain.Brand.Enums;
using WoD.Sdk.Beta.Be.Identity.Core.Organizations;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Extensions;

namespace OcharoBrand.Api.Access;

/// <summary>Requires <see cref="BrandPermissionConstants.Approve"/> for a body that approves a logo.</summary>
/// <remarks>Only the body tells an approval from a return to draft, which needs no more than an edit.</remarks>
[AttributeUsage(AttributeTargets.Method)]
public sealed class RequiresApprovalToApproveLogoAttribute : ActionFilterAttribute
{
    /// <inheritdoc />
    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (!context.ActionArguments.Values.OfType<SetLogoStatusApiRequest>().Any(request => request.Status == LogoStatus.Approved))
            return;
        var organization = context.HttpContext.RequestServices.GetRequiredService<IOptions<BrandAccessOptions>>().Value.OrganizationId;
        if (!context.HttpContext.User.HasOrganizationPermission(organization, BrandPermissionConstants.Approve))
            context.Result = ((ControllerBase)context.Controller).ToProblem(BrandErrors.ApprovalPermissionRequired());
    }
}
