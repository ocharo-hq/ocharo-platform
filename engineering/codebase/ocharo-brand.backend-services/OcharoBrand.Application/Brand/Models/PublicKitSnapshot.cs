using OcharoBrand.Domain.Brand;

namespace OcharoBrand.Application.Brand.Models;

/// <summary>Represents the public kit every app reads at one moment.</summary>
public sealed record PublicKitSnapshot
{
    /// <summary>Gets the latest release.</summary>
    public required BrandRelease Release { get; init; }

    /// <summary>Gets the active appearance.</summary>
    public BrandAppearance? Appearance { get; init; }

    /// <summary>Gets the release's palette with the active appearance's accent.</summary>
    public required IReadOnlyList<BrandColor> Palette { get; init; }

    /// <summary>Gets the file each filled slot shows, by slot.</summary>
    public required IReadOnlyDictionary<string, PublicKitLogo> Logos { get; init; }

    /// <summary>Gets when a scheduled appearance next starts or ends.</summary>
    public DateTimeOffset? NextBoundaryAt { get; init; }

    /// <summary>Gets when the snapshot must be read again.</summary>
    public required DateTimeOffset ExpiresAt { get; init; }
}
