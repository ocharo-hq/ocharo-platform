namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Models;

/// <summary>Represents what a person agreed to when they publish a product release.</summary>
/// <param name="Fingerprint">The fingerprint of the changes they reviewed.</param>
/// <param name="Note">Why they publish it.</param>
/// <param name="IsRemovalAllowed">Whether they agreed to what leaves the public site.</param>
public sealed record ProductReleaseApproval(string? Fingerprint, string? Note, bool IsRemovalAllowed);
