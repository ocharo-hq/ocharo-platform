using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents a prepared release in a design's release list.</summary>
/// <param name="Id">The release id.</param>
/// <param name="DesignId">The design it was prepared from.</param>
/// <param name="DesignRevision">The design revision it was prepared from.</param>
/// <param name="Slug">The address it publishes at.</param>
/// <param name="Locale">Its language.</param>
/// <param name="CreatedAtUtc">When it was prepared.</param>
/// <param name="PreparedBy">Who prepared it; null for a release from before that was kept.</param>
/// <param name="PublishedAtUtc">When it was last published; null while it was not.</param>
/// <param name="PublishedBy">Who published it last.</param>
/// <param name="FirstPublishedAtUtc">When it was first published; null while it was published once or never.</param>
/// <param name="FirstPublishedBy">Who published it first.</param>
/// <param name="WithdrawnAtUtc">When it was withdrawn; null while it was not.</param>
/// <param name="WithdrawnBy">Who withdrew it.</param>
/// <param name="IsCurrent">Whether the public reader serves it now in its language.</param>
/// <param name="IsOutdated">Whether the design, its products or the settings were saved since it was prepared.</param>
/// <param name="ExcludedProducts">The products it leaves out; null for a release from before that was kept.</param>
public sealed record CatalogueReleaseSummary(
    Guid Id,
    Guid DesignId,
    int DesignRevision,
    string Slug,
    string Locale,
    DateTimeOffset CreatedAtUtc,
    CataloguePerson? PreparedBy,
    DateTimeOffset? PublishedAtUtc,
    CataloguePerson? PublishedBy,
    DateTimeOffset? FirstPublishedAtUtc,
    CataloguePerson? FirstPublishedBy,
    DateTimeOffset? WithdrawnAtUtc,
    CataloguePerson? WithdrawnBy,
    bool IsCurrent,
    bool IsOutdated,
    IReadOnlyList<ExcludedProduct>? ExcludedProducts);
