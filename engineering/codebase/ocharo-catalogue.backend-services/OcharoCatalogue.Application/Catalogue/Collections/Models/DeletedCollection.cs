using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Collections.Models;

/// <summary>Represents one deletion of a collection.</summary>
/// <param name="Id">The deletion's own id.</param>
/// <param name="CollectionId">The collection's id, which a new collection may have taken since.</param>
/// <param name="Names">Its name in every language that had one, by its code.</param>
/// <param name="Revision">The revision that was deleted.</param>
/// <param name="DeletedAtUtc">When it was deleted.</param>
/// <param name="DeletedBy">Who deleted it.</param>
public sealed record DeletedCollection(
    Guid Id,
    string CollectionId,
    IReadOnlyDictionary<string, string> Names,
    int Revision,
    DateTimeOffset DeletedAtUtc,
    CataloguePerson? DeletedBy);
