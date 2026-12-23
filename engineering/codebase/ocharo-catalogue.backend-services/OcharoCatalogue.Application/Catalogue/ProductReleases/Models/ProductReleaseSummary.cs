using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents a product release in the history list.</summary>
/// <param name="Id">The release id.</param>
/// <param name="Revision">Its number, from 1.</param>
/// <param name="Note">Why it was published.</param>
/// <param name="ProductCount">How many products it holds.</param>
/// <param name="CollectionCount">How many collections it holds.</param>
/// <param name="PublishedAtUtc">When it was published.</param>
/// <param name="PublishedBy">Who published it; null when the host made it.</param>
/// <param name="IsMadeBySystem">Whether the host made it at a boot, for the reason in <paramref name="Note"/>.</param>
/// <param name="SourceReleaseId">The older release it puts back; null for one made from the saved products.</param>
/// <param name="WithdrawnAtUtc">When it was withdrawn; null while it was not.</param>
/// <param name="WithdrawnBy">Who withdrew it.</param>
/// <param name="WithdrawalReason">Why it was withdrawn.</param>
/// <param name="IsLive">Whether the public feed serves it now.</param>
/// <param name="HasSnapshot">Whether what it shows is still kept.</param>
public sealed record ProductReleaseSummary(
    Guid Id,
    int Revision,
    string Note,
    int ProductCount,
    int CollectionCount,
    DateTimeOffset PublishedAtUtc,
    CataloguePerson? PublishedBy,
    bool IsMadeBySystem,
    Guid? SourceReleaseId,
    DateTimeOffset? WithdrawnAtUtc,
    CataloguePerson? WithdrawnBy,
    string? WithdrawalReason,
    bool IsLive,
    bool HasSnapshot);
