using Microsoft.AspNetCore.Mvc;

namespace OcharoEvents.Api.Access.Filters;

/// <summary>Runs <see cref="OrganizationAccessFilter"/> before each action, ahead of the model-state check.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class OrganizationAccessAttribute : TypeFilterAttribute
{
    /// <summary>Holds the filter's order: before the automatic model-state check.</summary>
    public const int FilterOrder = -3000;

    /// <summary>Initializes the attribute.</summary>
    public OrganizationAccessAttribute() : base(typeof(OrganizationAccessFilter)) => Order = FilterOrder;
}
