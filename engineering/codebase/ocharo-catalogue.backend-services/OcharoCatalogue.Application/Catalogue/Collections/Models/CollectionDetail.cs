using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Collections.Models;

/// <summary>Represents a collection with its revision stamp.</summary>
/// <param name="Document">The collection.</param>
/// <param name="Names">Its name in every language that has one, by its code.</param>
/// <param name="Revision">The saved revision.</param>
/// <param name="UpdatedAt">When it was saved.</param>
/// <param name="SavedBy">Who saved it; null for a revision from before that was kept.</param>
public sealed record CollectionDetail(
    CollectionDocument Document,
    IReadOnlyDictionary<string, string> Names,
    int Revision,
    DateTimeOffset UpdatedAt,
    CataloguePerson? SavedBy);
