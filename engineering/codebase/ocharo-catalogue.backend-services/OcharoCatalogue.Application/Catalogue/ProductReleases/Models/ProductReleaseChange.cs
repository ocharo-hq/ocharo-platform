namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a publish does to one product or collection of the public feed.</summary>
/// <param name="Id">The product or collection id.</param>
/// <param name="Name">Its name, in the first language that has one.</param>
/// <param name="AddedLocales">The languages it enters; none for a collection.</param>
/// <param name="RemovedLocales">The languages it leaves; none for a collection.</param>
/// <param name="Fields">What reads differently, such as <c>pricing</c>; none when it is added or removed.</param>
public sealed record ProductReleaseChange(
    string Id,
    string Name,
    IReadOnlyList<string> AddedLocales,
    IReadOnlyList<string> RemovedLocales,
    IReadOnlyList<string> Fields);
