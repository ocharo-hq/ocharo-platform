using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Domain.Sourcing.Enums;
using BrandWorkspace.Domain.Sourcing.Models;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace BrandWorkspace.Application.Sourcing.Repositories;

/// <summary>Persists organization-scoped suppliers, their routes and people, and content-addressed media.</summary>
public interface ISourcingRepository
{
    /// <summary>Reads a page of suppliers, searched and filtered by stage, and the number that match.</summary>
    Task<ListPage<SupplierSummary>> GetSuppliersAsync(
        Guid organizationId,
        string? query,
        SupplierStageType? stage,
        int limit,
        int offset,
        CancellationToken token);

    /// <summary>Reads a supplier with its people and routes; not found when the organization lacks it.</summary>
    Task<Result<Supplier>> GetSupplierAsync(Guid organizationId, Guid supplierId, CancellationToken token);

    Task<Supplier?> FindSupplierByKeyAsync(Guid organizationId, string key, CancellationToken token);

    /// <summary>Adds a supplier; a conflict when its import key is already used.</summary>
    Task<Result<Supplier>> CreateSupplierAsync(
        Guid organizationId,
        string actor,
        string? key,
        SupplierInput input,
        CancellationToken token);

    /// <summary>Changes a supplier at its expected revision; not found, or a conflict when it changed since.</summary>
    Task<Result<Supplier>> UpdateSupplierAsync(
        Guid organizationId,
        Guid supplierId,
        int expectedRevision,
        SupplierInput input,
        CancellationToken token);

    /// <summary>Adds a person to a supplier; not found when the organization lacks the supplier.</summary>
    Task<Result<SupplierPerson>> CreatePersonAsync(
        Guid organizationId,
        string actor,
        Guid supplierId,
        PersonInput input,
        CancellationToken token);

    /// <summary>Changes a person at their expected revision; not found, or a conflict when stale.</summary>
    Task<Result<SupplierPerson>> UpdatePersonAsync(
        Guid organizationId,
        Guid personId,
        int expectedRevision,
        PersonInput input,
        CancellationToken token);

    /// <summary>Removes a person at their expected revision; not found, or a conflict when stale.</summary>
    Task<Result> DeletePersonAsync(Guid organizationId, Guid personId, int expectedRevision, CancellationToken token);

    /// <summary>
    /// Adds a contact route; not found without the supplier, invalid for another supplier's person, a conflict when
    /// the route exists.
    /// </summary>
    Task<Result<ContactRoute>> CreateRouteAsync(
        Guid organizationId,
        string actor,
        Guid supplierId,
        RouteInput input,
        CancellationToken token);

    /// <summary>Changes a contact route at its expected revision; not found, invalid, or a conflict.</summary>
    Task<Result<ContactRoute>> UpdateRouteAsync(
        Guid organizationId,
        Guid routeId,
        int expectedRevision,
        RouteInput input,
        CancellationToken token);

    /// <summary>Removes a contact route at its expected revision; not found, or a conflict when stale.</summary>
    Task<Result> DeleteRouteAsync(Guid organizationId, Guid routeId, int expectedRevision, CancellationToken token);

    /// <summary>Reads a page of media, by supplier or inbox, and the number of items that match.</summary>
    Task<ListPage<SourcingMedia>> GetMediaAsync(
        Guid organizationId,
        Guid? supplierId,
        bool unassigned,
        int limit,
        int offset,
        CancellationToken token);

    Task<SourcingMediaTotals> GetMediaTotalsAsync(Guid organizationId, CancellationToken token);

    Task<SourcingMedia?> FindMediaBySha256Async(Guid organizationId, string sha256, CancellationToken token);

    /// <summary>Tells whether media may name a supplier; invalid for one outside the organization.</summary>
    Task<Result> CheckSupplierAsync(Guid organizationId, Guid supplierId, CancellationToken token);

    /// <summary>Finds media by its bytes and keeps its Files file; none when the organization lacks it.</summary>
    /// <remarks><paramref name="keep"/> runs for a row that names a file, while no delete can take it.</remarks>
    Task<SourcingMedia?> KeepMediaAsync(
        Guid organizationId,
        string sha256,
        SourcingFileAction keep,
        CancellationToken token);

    Task<IReadOnlyList<Guid>> FindNearDuplicatesAsync(
        Guid organizationId,
        long perceptualHash,
        int maximumDistance,
        Guid excludedMediaId,
        CancellationToken token);

    /// <summary>Stores media once per organization; invalid for a supplier outside the organization.</summary>
    /// <remarks><paramref name="keep"/> runs for a <paramref name="fileId"/> before the row is committed.</remarks>
    Task<Result<SourcingMediaUpload>> CreateMediaAsync(
        Guid organizationId,
        string actor,
        NewSourcingMedia media,
        string? fileId,
        SourcingFileAction keep,
        CancellationToken token);

    /// <summary>Gives a Files file back when no stored content of the organization has these bytes.</summary>
    /// <remarks><paramref name="release"/> runs while no upload of the same bytes can take the file.</remarks>
    Task ReleaseUnheldAsync(
        Guid organizationId,
        string sha256,
        string fileId,
        SourcingFileAction release,
        CancellationToken token);

    /// <summary>Changes a media item at its expected revision; invalid, not found, or a conflict.</summary>
    Task<Result<SourcingMedia>> UpdateMediaAsync(
        Guid organizationId,
        Guid mediaId,
        int expectedRevision,
        MediaUpdateInput input,
        CancellationToken token);

    /// <summary>Moves media to a supplier, or the inbox; invalid for a supplier outside the organization.</summary>
    Task<Result<int>> AssignMediaAsync(
        Guid organizationId,
        IReadOnlyList<Guid> mediaIds,
        Guid? supplierId,
        CancellationToken token);

    /// <summary>Removes a media item and its bytes at its expected revision; not found, or a conflict.</summary>
    /// <remarks><paramref name="release"/> runs for a Files file, uncancelled; its failure keeps the row.</remarks>
    Task<Result> DeleteMediaAsync(
        Guid organizationId,
        Guid mediaId,
        int expectedRevision,
        SourcingFileAction release,
        CancellationToken token);

    /// <summary>Reads an original's Files file, or its bytes; not found when the organization lacks it.</summary>
    /// <remarks>With <paramref name="preferFile"/>, the bytes of a row that names a file are not read.</remarks>
    Task<Result<SourcingMediaContent>> GetMediaContentAsync(
        Guid organizationId,
        Guid mediaId,
        bool preferFile,
        CancellationToken token);

    /// <summary>Reads a thumbnail's Files file, or its bytes; not found when the item has none.</summary>
    /// <remarks>With <paramref name="preferFile"/>, the bytes of a row that names a file are not read.</remarks>
    Task<Result<SourcingThumbnail>> GetMediaThumbnailAsync(
        Guid organizationId,
        Guid mediaId,
        bool preferFile,
        CancellationToken token);
}
