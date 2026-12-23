namespace OcharoBrand.Api.Access;

/// <summary>Holds the permissions Brand's private API checks, as Identity's roles grant them.</summary>
public static class BrandPermissionConstants
{
    /// <summary>Holds the permission every write of the private API needs.</summary>
    public const string Edit = "brand:edit";

    /// <summary>Holds the permission a write that can reach consumers needs, beside <see cref="Edit"/>.</summary>
    public const string Approve = "brand:approve";
}
