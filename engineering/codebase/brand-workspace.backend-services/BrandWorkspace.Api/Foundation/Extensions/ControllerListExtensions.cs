using System.Globalization;
using BrandWorkspace.Application.Foundation.Models;
using Microsoft.AspNetCore.Mvc;
using WoD.Sdk.Beta.Be.Web.Contracts;

namespace BrandWorkspace.Api.Foundation.Extensions;

/// <summary>Extends controllers with list answers that name the whole list's size.</summary>
public static class ControllerListExtensions
{
    /// <summary>Holds the response header carrying the number of rows the whole list holds.</summary>
    private const string TotalCountHeader = "X-Total-Count";

    /// <summary>Answers a page as its rows, with the whole list's size in a header.</summary>
    /// <param name="controller">The controller that answers.</param>
    /// <param name="page">The page.</param>
    public static IActionResult OkPage<T>(this ControllerBase controller, ListPage<T> page)
    {
        controller.Response.Headers[TotalCountHeader] = page.Total.ToString(CultureInfo.InvariantCulture);
        return controller.Ok(ApiResponse<IReadOnlyList<T>>.Ok(page.Items));
    }

    /// <summary>Answers a list that is never cut into pages, with its size in the same header.</summary>
    /// <param name="controller">The controller that answers.</param>
    /// <param name="items">Every row of the list.</param>
    public static IActionResult OkList<T>(this ControllerBase controller, IReadOnlyList<T> items) =>
        controller.OkPage(new ListPage<T>(items, items.Count));
}
