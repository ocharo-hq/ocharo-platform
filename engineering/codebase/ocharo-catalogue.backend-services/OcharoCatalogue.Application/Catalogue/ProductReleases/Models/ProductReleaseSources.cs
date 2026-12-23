namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what tells a later boot whether a person saved something since a product release.</summary>
/// <param name="PersonSaves">The saves that named a person when the release was made.</param>
/// <param name="PutBack">What it shows although hidden as saved; null unless a person put it back.</param>
public sealed record ProductReleaseSources(IReadOnlyList<PersonSave> PersonSaves, ProductReleaseHolds? PutBack)
{
    /// <summary>Holds the sources of the time before the first release.</summary>
    public static readonly ProductReleaseSources None = new([], null);
}
