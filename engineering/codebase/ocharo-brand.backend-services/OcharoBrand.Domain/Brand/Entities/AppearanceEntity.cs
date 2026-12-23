using OcharoBrand.Domain.Brand.Enums;

namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a brand appearance entity.</summary>
public sealed record AppearanceEntity
{
    /// <summary>Gets or sets the appearance's id.</summary>
    public required string Id { get; set; }

    /// <summary>Gets or sets the appearance's revision, one more on every save.</summary>
    public required int Revision { get; set; }

    /// <summary>Gets or sets when the appearance starts.</summary>
    public required DateTimeOffset StartsAt { get; set; }

    /// <summary>Gets or sets when the appearance ends.</summary>
    public required DateTimeOffset EndsAt { get; set; }

    /// <summary>Gets or sets the appearance's status.</summary>
    public required AppearanceStatus Status { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who scheduled the appearance.</summary>
    public string? ScheduledBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who scheduled the appearance.</summary>
    public string? ScheduledByName { get; set; }

    /// <summary>Gets or sets when the appearance was last saved or cancelled.</summary>
    public DateTimeOffset? UpdatedAt { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who last saved or cancelled the appearance.</summary>
    public string? UpdatedBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who last saved or cancelled the appearance.</summary>
    public string? UpdatedByName { get; set; }

    /// <summary>Gets or sets the appearance's stored document.</summary>
    public required string Json { get; set; }
}
