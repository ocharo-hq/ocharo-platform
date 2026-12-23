namespace OcharoCatalogue.Domain.Catalogue.Models;

/// <summary>Represents the person a save, publish or withdrawal is recorded under.</summary>
/// <param name="Subject">The person's id in Identity (<c>sub</c>).</param>
/// <param name="Name">The display name the session carried then; null when it carried none.</param>
public sealed record CataloguePerson(string Subject, string? Name)
{
    /// <summary>Holds the longest subject a row keeps.</summary>
    public const int MaximumSubjectLength = 255;

    /// <summary>Holds the longest name a row keeps.</summary>
    public const int MaximumNameLength = 256;

    /// <summary>Reads the person a row names; null for a row from before that was kept, or the host made.</summary>
    /// <param name="subject">The row's subject.</param>
    /// <param name="name">The row's name.</param>
    public static CataloguePerson? From(string? subject, string? name)
    {
        return subject is null ? null : new CataloguePerson(subject, name);
    }

    /// <summary>Reads who saved a row's revision; null when the row names a person for an older one.</summary>
    /// <param name="subject">The row's subject.</param>
    /// <param name="name">The row's name.</param>
    /// <param name="namedRevision">The revision the row names its person for.</param>
    /// <param name="revision">The row's revision.</param>
    public static CataloguePerson? From(
        string? subject,
        string? name,
        int? namedRevision,
        int revision)
    {
        return namedRevision == revision ? From(subject, name) : null;
    }
}
