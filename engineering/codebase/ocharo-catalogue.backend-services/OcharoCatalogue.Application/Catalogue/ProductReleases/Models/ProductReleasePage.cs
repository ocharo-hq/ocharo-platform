namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents one page of the product releases, newest first.</summary>
/// <param name="Releases">The releases of the page; none past the last one.</param>
/// <param name="TotalCount">How many releases there are on every page together.</param>
public sealed record ProductReleasePage(IReadOnlyList<ProductReleaseSummary> Releases, int TotalCount);
