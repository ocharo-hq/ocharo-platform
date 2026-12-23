namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a logo version entity.</summary>
public sealed record LogoVersionEntity
{
    /// <summary>Gets or sets the logo version's id.</summary>
    public required string Id { get; set; }

    /// <summary>Gets or sets the slot the file is for.</summary>
    public required string Slot { get; set; }

    /// <summary>Gets or sets the file's SHA-256.</summary>
    public required string Sha256 { get; set; }

    /// <summary>Gets or sets when the file was uploaded.</summary>
    public required DateTimeOffset UploadedAt { get; set; }

    /// <summary>Gets or sets when the file was approved; none while it is a draft.</summary>
    public DateTimeOffset? ApprovedAt { get; set; }

    /// <summary>Gets or sets the <c>sub</c> of the person who approved the file.</summary>
    public string? ApprovedBySubject { get; set; }

    /// <summary>Gets or sets the name of the person who approved the file.</summary>
    public string? ApprovedByName { get; set; }

    /// <summary>Gets or sets the logo version's stored document.</summary>
    public required string Json { get; set; }
}
