namespace OcharoBrand.Api.Access;

/// <summary>Declares the permission a write route needs.</summary>
/// <param name="permission">One of <see cref="BrandPermissionConstants"/>.</param>
[AttributeUsage(AttributeTargets.Method)]
public sealed class RequiresBrandPermissionAttribute(string permission) : Attribute
{
    /// <summary>Gets the permission the route needs.</summary>
    public string Permission { get; } = permission;
}
