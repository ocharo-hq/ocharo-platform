using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Enums;

namespace OcharoBrand.Application.Brand.Models;

/// <summary>Represents an uploaded logo file with its review.</summary>
public sealed record LogoVersionModel
{
    /// <summary>Gets the logo version's id.</summary>
    public required string Id { get; init; }

    /// <summary>Gets the slot the file is for.</summary>
    public required string Slot { get; init; }

    /// <summary>Gets the file's SHA-256.</summary>
    public required string Sha256 { get; init; }

    /// <summary>Gets the uploaded file's name.</summary>
    public required string FileName { get; init; }

    /// <summary>Gets the file's media type.</summary>
    public required string ContentType { get; init; }

    /// <summary>Gets the file's size in bytes.</summary>
    public required long ByteLength { get; init; }

    /// <summary>Gets the image's width in pixels.</summary>
    public int? Width { get; init; }

    /// <summary>Gets the image's height in pixels.</summary>
    public int? Height { get; init; }

    /// <summary>Gets whether the file has a WebP preview.</summary>
    public required bool HasPreview { get; init; }

    /// <summary>Gets the file's review status.</summary>
    public required LogoStatus Status { get; init; }

    /// <summary>Gets the uploader's note.</summary>
    public string? Note { get; init; }

    /// <summary>Gets the seed file the version came from.</summary>
    public string? SourcePath { get; init; }

    /// <summary>Gets when the file was uploaded.</summary>
    public required DateTimeOffset UploadedAt { get; init; }

    /// <summary>Gets when the file was approved.</summary>
    public DateTimeOffset? ApprovedAt { get; init; }

    /// <summary>Gets the person who approved the file.</summary>
    public BrandActor? ApprovedBy { get; init; }
}
