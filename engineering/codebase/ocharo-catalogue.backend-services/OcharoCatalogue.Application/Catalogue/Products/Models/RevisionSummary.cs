using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Products.Models;

/// <summary>Represents a saved revision in the history list.</summary>
/// <param name="Revision">The revision number.</param>
/// <param name="SavedAt">When the revision was saved.</param>
/// <param name="Summary">What the save changed.</param>
/// <param name="SavedBy">Who saved it; null for a revision from before that was kept, or saved by the host.</param>
public sealed record RevisionSummary(
    int Revision,
    DateTimeOffset SavedAt,
    string Summary,
    CataloguePerson? SavedBy);
