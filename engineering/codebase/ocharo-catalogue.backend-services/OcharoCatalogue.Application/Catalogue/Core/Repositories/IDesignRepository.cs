using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Application.Catalogue.Core.Repositories;

/// <summary>Defines durable catalogue designs, their revisions, prepared releases and publications.</summary>
public interface IDesignRepository
{
    /// <summary>Gets the gallery cards of the designs, last updated first, without loading their documents.</summary>
    /// <param name="archived">Whether archived designs are listed too.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CatalogueDesignSummary>> SummariesAsync(bool archived, CancellationToken ct);

    /// <summary>Gets the designs with their documents, archived ones included when asked.</summary>
    /// <param name="archived">Whether archived designs are listed too.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CatalogueDesignRecord>> ListAsync(bool archived, CancellationToken ct);

    /// <summary>Finds a design; null when none has <paramref name="id"/>.</summary>
    /// <param name="id">The design id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CatalogueDesignRecord?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>Saves a design with a new revision: an insert without <paramref name="expectedRevision"/>.</summary>
    /// <remarks>A slug another live design holds in the same language fails as a conflict.</remarks>
    /// <param name="record">The design row.</param>
    /// <param name="expectedRevision">The revision the caller edited; null for a new design.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<CatalogueDesignRecord> SaveAsync(
        CatalogueDesignRecord record,
        int? expectedRevision,
        CancellationToken ct);

    /// <summary>Archives a design at <paramref name="expectedRevision"/> and drops its publications.</summary>
    /// <param name="id">The design id.</param>
    /// <param name="expectedRevision">The revision the caller archives.</param>
    /// <param name="now">The archive time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task ArchiveAsync(
        Guid id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Restores an archived design and withdraws its earlier releases, so nothing is public again.</summary>
    /// <param name="id">The design id.</param>
    /// <param name="expectedRevision">The archived revision the caller restores.</param>
    /// <param name="now">The restore time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<CatalogueDesignRecord> RestoreAsync(
        Guid id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Gets the history lines of a design's saved revisions, newest first, without their documents.</summary>
    /// <param name="id">The design id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<DesignRevisionSummary>> RevisionsAsync(Guid id, CancellationToken ct);

    /// <summary>Finds one saved revision of a design; null when it does not exist.</summary>
    /// <param name="id">The design id.</param>
    /// <param name="revision">The revision number.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CatalogueDesignRevisionRecord?> RevisionAsync(
        Guid id,
        int revision,
        CancellationToken ct);

    /// <summary>Gets the summaries of a design's prepared releases, newest first, without their documents.</summary>
    /// <param name="designId">The design id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<StoredRelease>> ReleasesAsync(Guid designId, CancellationToken ct);

    /// <summary>Gets every prepared release of the designs with its document, newest first.</summary>
    /// <param name="designIds">The design ids.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CatalogueReleaseRecord>> ReleaseRecordsAsync(
        IReadOnlyCollection<Guid> designIds,
        CancellationToken ct);

    /// <summary>Finds a prepared release; null when none has <paramref name="releaseId"/>.</summary>
    /// <param name="releaseId">The release id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CatalogueReleaseRecord?> ReleaseAsync(Guid releaseId, CancellationToken ct);

    /// <summary>
    /// Saves a prepared release with its artifacts: those whose bytes the database keeps, and files in WoD Files.
    /// </summary>
    /// <param name="release">The release row.</param>
    /// <param name="artifacts">The artifacts the database keeps, read one at a time.</param>
    /// <param name="files">The artifacts WoD Files holds.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task PrepareAsync(
        CatalogueReleaseRecord release,
        IReadOnlyList<ReleaseArtifact> artifacts,
        IReadOnlyList<CatalogueReleaseFileRecord> files,
        CancellationToken ct);

    /// <summary>Publishes a prepared release in its language; the design's other languages stay public.</summary>
    /// <param name="designId">The design id.</param>
    /// <param name="releaseId">The release id.</param>
    /// <param name="expectedRevision">The design revision the release was prepared from.</param>
    /// <param name="now">The publication time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<CatalogueReleaseRecord> PublishAsync(
        Guid designId,
        Guid releaseId,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Withdraws every published release of a design at <paramref name="expectedRevision"/>.</summary>
    /// <param name="designId">The design id.</param>
    /// <param name="expectedRevision">The design revision the caller withdraws.</param>
    /// <param name="now">The withdrawal time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task WithdrawAsync(
        Guid designId,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>
    /// Finds the published release of a slug and language, or the pinned one; null when none is readable.
    /// </summary>
    /// <param name="slug">The catalogue slug.</param>
    /// <param name="locale">The catalogue language.</param>
    /// <param name="releaseId">The pinned release; null for the current one.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CatalogueReleaseRecord?> PublishedAsync(
        string slug,
        string locale,
        Guid? releaseId,
        CancellationToken ct);

    /// <summary>Gets the editions currently published in a language, without loading their documents.</summary>
    /// <param name="locale">The catalogue language.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<PublishedEditionSummary>> EditionsAsync(string locale, CancellationToken ct);

    /// <summary>Gets the ids of the releases currently published, in every language.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlySet<Guid>> PublishedReleaseIdsAsync(CancellationToken ct);

    /// <summary>Gets the languages <paramref name="slug"/> is currently published in.</summary>
    /// <param name="slug">The catalogue slug.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<string>> PublishedLocalesAsync(string slug, CancellationToken ct);

    /// <summary>Gets the publicly accessible releases whose document text holds <paramref name="sha256"/>.</summary>
    /// <remarks>Read the document to confirm the hash is one of its images.</remarks>
    /// <param name="sha256">The media SHA-256; a value of another shape matches nothing.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CatalogueReleaseRecord>> PublicReleasesByMediaHashAsync(string sha256, CancellationToken ct);

    /// <summary>Opens an artifact whose bytes the database holds; null when it holds none.</summary>
    /// <remarks>The content is read while this repository lives, one read at a time.</remarks>
    /// <param name="sha256">The artifact's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ReleaseAssetContent?> OpenAssetAsync(string sha256, CancellationToken ct);

    /// <summary>Gets which of <paramref name="hashes"/> name artifacts whose bytes the database holds.</summary>
    /// <param name="hashes">The SHA-256 of each artifact.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlySet<string>> HeldAssetsAsync(IReadOnlyCollection<string> hashes, CancellationToken ct);

    /// <summary>Finds the WoD Files id of a release artifact; null while only the database holds it.</summary>
    /// <param name="sha256">The artifact's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CatalogueReleaseFileRecord?> ReleaseFileAsync(string sha256, CancellationToken ct);

    /// <summary>Lists the artifacts the database holds with no Files id yet, as SHA-256 to content type.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyDictionary<string, string>> AssetsWithoutFileAsync(CancellationToken ct);

    /// <summary>Records the Files id of an artifact; a file uploaded again replaces the lost one.</summary>
    /// <param name="file">The artifact's Files record.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task SaveReleaseFileAsync(CatalogueReleaseFileRecord file, CancellationToken ct);
}
