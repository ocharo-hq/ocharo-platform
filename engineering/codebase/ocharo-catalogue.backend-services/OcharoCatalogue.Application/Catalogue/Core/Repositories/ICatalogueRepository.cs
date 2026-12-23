using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;

namespace OcharoCatalogue.Application.Catalogue.Core.Repositories;

/// <summary>
/// Defines durable catalogue state; saves are revision-checked, and a stale revision fails as a conflict.
/// </summary>
public interface ICatalogueRepository
{
    /// <summary>Gets every product row.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductRecord>> GetProductsAsync(CancellationToken ct);

    /// <summary>Gets the product rows <paramref name="criteria"/> matches, unordered.</summary>
    /// <param name="criteria">The columns to narrow by.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductRecord>> GetProductsAsync(ProductCriteria criteria, CancellationToken ct);

    /// <summary>Gets which of <paramref name="hashes"/> are images of a product, reading each product once.</summary>
    /// <param name="hashes">The media SHA-256 values.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlySet<string>> GetProductMediaHashesAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct);

    /// <summary>Gets the product ids, unordered.</summary>
    /// <param name="garmentType">The garment family key; null for every family.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<string>> GetProductIdsAsync(string? garmentType, CancellationToken ct);

    /// <summary>Gets the garment type keys at least one product has, in order.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<string>> GetGarmentTypesInUseAsync(CancellationToken ct);

    /// <summary>Finds a product row; null when none has <paramref name="id"/>.</summary>
    /// <param name="id">The product id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductRecord?> FindProductAsync(string id, CancellationToken ct);

    /// <summary>Inserts a new product at revision 1 together with its first revision snapshot.</summary>
    /// <remarks>A taken id fails as a conflict, a garment type outside the settings as invalid.</remarks>
    /// <param name="record">The product row.</param>
    /// <param name="summary">The history line of the first revision.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<ProductRecord> InsertProductAsync(
        ProductRecord record,
        string summary,
        CancellationToken ct);

    /// <summary>
    /// Replaces a product when its stored revision equals <paramref name="expectedRevision"/>; stores a snapshot.
    /// </summary>
    /// <remarks>A new garment type outside the settings fails as invalid.</remarks>
    /// <param name="record">The new product row.</param>
    /// <param name="expectedRevision">The revision the caller edited.</param>
    /// <param name="summary">The history line of the new revision.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<ProductRecord> UpdateProductAsync(
        ProductRecord record,
        int expectedRevision,
        string summary,
        CancellationToken ct);

    /// <summary>Replaces several products in one transaction, all of them or none.</summary>
    /// <remarks>Name each product once; on any id returned, nothing was written.</remarks>
    /// <param name="updates">The new rows with the revision each was edited at.</param>
    /// <param name="ct">The token that cancels the write.</param>
    /// <returns>The ids missing or no longer at their expected revision; empty when every product was saved.</returns>
    Task<IReadOnlyList<string>> UpdateProductRangeAsync(
        IReadOnlyList<ProductUpdate> updates,
        CancellationToken ct);

    /// <summary>Gets the history lines of a product's saved revisions, newest first, without their documents.</summary>
    /// <param name="productId">The product id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<RevisionSummary>> GetRevisionsAsync(string productId, CancellationToken ct);

    /// <summary>Finds one saved revision of a product; null when it does not exist.</summary>
    /// <param name="productId">The product id.</param>
    /// <param name="revision">The revision number.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<ProductRevisionRecord?> FindRevisionAsync(
        string productId,
        int revision,
        CancellationToken ct);

    /// <summary>Gets how far every product was saved, and how far by this build.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductSaves>> GetProductSavesAsync(CancellationToken ct);

    /// <summary>Gets one saved revision of each product, unordered; one that does not exist is left out.</summary>
    /// <param name="revisions">The revision to read of each product, by the product's id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductRevisionRecord>> GetProductRevisionsAsync(
        IReadOnlyDictionary<string, int> revisions,
        CancellationToken ct);

    /// <summary>Gets every revision of some products that this build saved, unordered.</summary>
    /// <param name="productIds">The product ids.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<ProductRevisionRecord>> GetNamedProductRevisionsAsync(
        IReadOnlyCollection<string> productIds,
        CancellationToken ct);

    /// <summary>Gets every collection row.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CollectionRecord>> GetCollectionsAsync(CancellationToken ct);

    /// <summary>Finds a collection row; null when none has <paramref name="id"/>.</summary>
    /// <param name="id">The collection id.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<CollectionRecord?> FindCollectionAsync(string id, CancellationToken ct);

    /// <summary>
    /// Saves a collection: an insert without <paramref name="expectedRevision"/>, else a revision-checked update.
    /// </summary>
    /// <param name="record">The collection row.</param>
    /// <param name="expectedRevision">The revision the caller edited; null for a new collection.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<CollectionRecord> SaveCollectionAsync(
        CollectionRecord record,
        int? expectedRevision,
        CancellationToken ct);

    /// <summary>Deletes a collection at the revision the caller saw, and records who deleted what.</summary>
    /// <remarks>A missing collection fails as not found, a stale revision as a conflict.</remarks>
    /// <param name="id">The collection id.</param>
    /// <param name="expectedRevision">The revision the caller saw.</param>
    /// <param name="now">The current time.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task DeleteCollectionAsync(
        string id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct);

    /// <summary>Gets every deleted collection as it was, the latest deletion first.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<CollectionDeletionRecord>> GetCollectionDeletionsAsync(CancellationToken ct);

    /// <summary>Finds a stored file by its SHA-256; null when unknown.</summary>
    /// <param name="sha256">The file's SHA-256.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<MediaBlobRecord?> FindMediaAsync(string sha256, CancellationToken ct);

    /// <summary>Gets the stored files <paramref name="hashes"/> name, unordered; an unknown hash has no row.</summary>
    /// <param name="hashes">The SHA-256 values to look up.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<MediaBlobRecord>> GetMediaAsync(IReadOnlyCollection<string> hashes, CancellationToken ct);

    /// <summary>Gets which of <paramref name="hashes"/> name a stored file.</summary>
    /// <param name="hashes">The SHA-256 values to look up.</param>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlySet<string>> GetKnownMediaHashesAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct);

    /// <summary>Records a stored file unless its SHA-256 is recorded already, also by a write running beside.</summary>
    /// <param name="record">The stored file.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task AddMediaIfAbsentAsync(MediaBlobRecord record, CancellationToken ct);

    /// <summary>Gets the files stored before Files, which still have no file id.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<IReadOnlyList<MediaBlobRecord>> GetMediaWithoutFileAsync(CancellationToken ct);

    /// <summary>Records the Files file that holds a stored file's bytes.</summary>
    /// <param name="sha256">The stored file's SHA-256.</param>
    /// <param name="fileId">The Files file id.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task SetMediaFileAsync(
        string sha256,
        string fileId,
        CancellationToken ct);

    /// <summary>Finds the settings row; null until settings are first saved.</summary>
    /// <param name="ct">The token that cancels the read.</param>
    Task<SettingsRecord?> FindSettingsAsync(CancellationToken ct);

    /// <summary>
    /// Saves the settings row: an insert without <paramref name="expectedRevision"/>, else revision-checked.
    /// </summary>
    /// <remarks>Leaving out a garment type a product still has fails as invalid.</remarks>
    /// <param name="record">The settings row.</param>
    /// <param name="expectedRevision">The revision the caller edited; null for the first save.</param>
    /// <param name="ct">The token that cancels the write.</param>
    Task<SettingsRecord> SaveSettingsAsync(
        SettingsRecord record,
        int? expectedRevision,
        CancellationToken ct);
}
