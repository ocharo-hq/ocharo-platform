namespace OcharoBrand.Domain.Brand;

/// <summary>Represents the person behind a brand change.</summary>
/// <param name="Subject">The person's Identity <c>sub</c>.</param>
/// <param name="Name">The person's display name at the time of the change.</param>
public sealed record BrandActor(string Subject, string? Name);
