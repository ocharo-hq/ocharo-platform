using OcharoCatalogue.Application.Catalogue.ProductReleases.Enums;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents the last save of an item that names a person; an earlier build's saves name nobody.</summary>
/// <param name="Type">What was saved.</param>
/// <param name="ItemId">The item's id.</param>
/// <param name="Revision">The revision that names the person.</param>
/// <param name="SavedAt">When it was saved; only for a collection, whose revisions can start over.</param>
public sealed record PersonSave(
    PersonSaveType Type,
    string ItemId,
    int Revision,
    DateTimeOffset? SavedAt);
