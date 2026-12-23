namespace BrandWorkspace.Application.Foundation.Models;

/// <summary>Represents one page of a list and the number of rows the whole list holds.</summary>
public sealed record ListPage<T>(IReadOnlyList<T> Items, int Total);
