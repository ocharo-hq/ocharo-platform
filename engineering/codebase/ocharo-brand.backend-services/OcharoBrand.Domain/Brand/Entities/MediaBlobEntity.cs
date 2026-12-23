namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a stored image entity.</summary>
public sealed record MediaBlobEntity
{
    /// <summary>Gets or sets the image's SHA-256.</summary>
    public required string Sha256 { get; set; }

    /// <summary>Gets or sets the image's media type.</summary>
    public required string ContentType { get; set; }

    /// <summary>Gets or sets the image's size in bytes.</summary>
    public required long ByteLength { get; set; }

    /// <summary>Gets or sets the WoD Files file holding the bytes; none while they are only local.</summary>
    public string? FileId { get; set; }

    /// <summary>Gets or sets the local blob of an image stored before Files; empty for one stored in Files.</summary>
    public string BlobPath { get; set; } = "";

    /// <summary>Gets or sets the local blob of the image's WebP preview.</summary>
    public string? PreviewPath { get; set; }

    /// <summary>Gets or sets the image's width in pixels.</summary>
    public int? Width { get; set; }

    /// <summary>Gets or sets the image's height in pixels.</summary>
    public int? Height { get; set; }

    /// <summary>Gets or sets when the image was stored.</summary>
    public required DateTimeOffset StoredAt { get; set; }

    /// <summary>Gets or sets when the image first became public; none while it is private.</summary>
    public DateTimeOffset? DisclosedAt { get; set; }
}
