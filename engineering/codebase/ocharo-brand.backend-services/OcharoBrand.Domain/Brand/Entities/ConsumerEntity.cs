namespace OcharoBrand.Domain.Brand.Entities;

/// <summary>Represents a public kit consumer entity.</summary>
public sealed record ConsumerEntity
{
    /// <summary>Gets or sets the reading app's name.</summary>
    public required string App { get; set; }

    /// <summary>Gets or sets when the app's last recorded read happened.</summary>
    public required DateTimeOffset LastSeenAt { get; set; }

    /// <summary>Gets or sets the release the app was last served.</summary>
    public required int LastRelease { get; set; }

    /// <summary>Gets or sets the public path the app last read.</summary>
    public required string LastPath { get; set; }
}
