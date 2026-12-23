namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>Current collection row.</summary>
public sealed class CollectionRecord
{
    public string Id { get; set; } = "";
    public int SortOrder { get; set; }
    public int Revision { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public string Json { get; set; } = "";

    /// <summary>The person who saved revision <see cref="SavedByRevision"/>; not who saved a later one.</summary>
    public string? SavedBySubject { get; set; }
    public string? SavedByName { get; set; }

    /// <summary>The last revision a build that names people saved; an earlier build leaves it behind.</summary>
    public int? SavedByRevision { get; set; }

    /// <summary>When revision <see cref="SavedByRevision"/> was saved, which no other named save shares.</summary>
    public DateTimeOffset? SavedByAtUtc { get; set; }

    /// <summary>Whether revision <see cref="SavedByRevision"/> was unpublished; null when that was not kept.</summary>
    public bool? IsHiddenByPerson { get; set; }
}
