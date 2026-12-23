namespace BrandWorkspace.Application.Commerce.Models;

/// <summary>Represents what a publish would take off the public site.</summary>
/// <param name="Names">What would leave, each named for a person.</param>
/// <param name="ApprovableEditionIds">Prepared editions whose approval in the same publish keeps a catalogue.</param>
public sealed record PublicationRemovals(
    IReadOnlyList<string> Names,
    IReadOnlyList<Guid> ApprovableEditionIds);
