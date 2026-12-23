namespace OcharoCatalogue.Domain.Catalogue.Entities;

/// <summary>Single-row settings document.</summary>
public sealed class SettingsRecord
{
    public string Id { get; set; } = "";
    public int Revision { get; set; }
    public string Json { get; set; } = "";

    /// <summary>The person who saved revision <see cref="SavedByRevision"/>; not who saved a later one.</summary>
    public string? SavedBySubject { get; set; }
    public string? SavedByName { get; set; }

    /// <summary>The last revision a build that names people saved; an earlier build leaves it behind.</summary>
    public int? SavedByRevision { get; set; }
}
