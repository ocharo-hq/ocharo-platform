namespace BrandWorkspace.Infrastructure.Commerce.Settings;

/// <summary>Holds the <c>Commerce</c> section: who may adopt the preserved sources, and where they are.</summary>
public sealed record CommerceAdoptionSettings
{
    /// <summary>Holds the section name.</summary>
    public const string SectionName = "Commerce";

    /// <summary>Gets the configured id of the one organization that may adopt.</summary>
    public string? AdoptionOrganizationId { get; init; }

    /// <summary>Gets that organization; unset or unreadable, it is null and adoption is off.</summary>
    public Guid? AdoptingOrganization =>
        Guid.TryParse(AdoptionOrganizationId, out var id) && id != Guid.Empty ? id : null;

    /// <summary>Gets the folder holding the preserved sources; unset, a local run reads the repository's own.</summary>
    public string? SourceRoot { get; init; }
}
