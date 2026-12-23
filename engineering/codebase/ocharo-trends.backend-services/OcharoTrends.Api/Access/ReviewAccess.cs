using System.Security.Claims;
using OcharoTrends.Domain.Trends.Models;

namespace OcharoTrends.Api.Access;

/// <summary>Whether internal review is configured, and for which organization.</summary>
internal sealed record ReviewAccess(Guid OrganizationId, bool Enabled)
{
    internal const string MemberPolicy = "trends-member";
    internal const string EditorPolicy = "trends-editor";
    internal const string EditPermission = "trends:edit";

    internal static string? Subject(ClaimsPrincipal principal) => principal.FindFirstValue("sub")
        ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);

    /// <summary>The person a save is recorded under, for a principal the editor policy passed.</summary>
    internal static Reviewer ReviewerOf(ClaimsPrincipal principal) =>
        new(Subject(principal)!, principal.FindFirstValue("name") is { } name && !string.IsNullOrWhiteSpace(name) ? name : null);
}
