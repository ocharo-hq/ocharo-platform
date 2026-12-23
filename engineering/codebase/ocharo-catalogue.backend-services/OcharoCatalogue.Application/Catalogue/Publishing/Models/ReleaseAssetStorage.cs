using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents where a release's artifacts go.</summary>
/// <param name="Artifacts">The artifacts whose bytes the database keeps, read as the release is saved.</param>
/// <param name="Files">The files WoD Files holds.</param>
public sealed record ReleaseAssetStorage(
    IReadOnlyList<ReleaseArtifact> Artifacts,
    IReadOnlyList<CatalogueReleaseFileRecord> Files);
