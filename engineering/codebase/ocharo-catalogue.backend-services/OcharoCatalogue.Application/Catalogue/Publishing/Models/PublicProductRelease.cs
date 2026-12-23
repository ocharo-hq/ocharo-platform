namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents the product release a public feed answers from.</summary>
/// <param name="Id">The release id.</param>
/// <param name="PublishedAtUtc">When it was published.</param>
/// <param name="IsWithdrawn">Whether it was withdrawn; the feed then shows no product on purpose.</param>
public sealed record PublicProductRelease(Guid Id, DateTimeOffset PublishedAtUtc, bool IsWithdrawn);
