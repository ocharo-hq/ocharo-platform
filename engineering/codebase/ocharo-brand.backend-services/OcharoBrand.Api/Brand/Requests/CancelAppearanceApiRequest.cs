namespace OcharoBrand.Api.Brand.Requests;

/// <summary>Represents the cancel-appearance request body.</summary>
public sealed record CancelAppearanceApiRequest
{
    /// <summary>Gets the appearance's revision the editor opened.</summary>
    public int? ExpectedRevision { get; init; }
}
