using BrandWorkspace.Application.Commerce.Models;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Domain.Commerce.Models;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace BrandWorkspace.Application.Commerce.Repositories;

/// <summary>Persists brands' serialized commerce drafts and immutable releases within their organization.</summary>
public interface ICommerceRepository
{
    /// <summary>Reads the brand's draft, none before its first save; not found when the brand is unavailable.</summary>
    Task<Result<CommerceDraftLookup>> GetAsync(Guid organizationId, Guid brandId, CancellationToken token);

    /// <summary>
    /// Saves the next draft revision; invalid, not found, or a conflict on a stale revision or fixed slug.
    /// </summary>
    Task<Result<CommerceDraft>> SaveAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        CommerceSnapshot snapshot,
        IReadOnlyList<CommerceBlob> blobs,
        bool owner,
        CancellationToken token,
        bool preserveImportedPrices = false);

    /// <summary>Lists a page of the brand's releases, newest first; not found when the brand is unavailable.</summary>
    Task<Result<ListPage<CommerceReleaseSummary>>> ReleasesAsync(
        Guid organizationId,
        Guid brandId,
        int limit,
        int offset,
        CancellationToken token);

    /// <summary>Reads one release with its snapshot, withdrawn or not; not found when the brand has none such.</summary>
    Task<Result<CommerceRelease>> ReleaseAsync(
        Guid organizationId,
        Guid brandId,
        Guid releaseId,
        CancellationToken token);

    /// <summary>Publishes the draft revision, first approving the editions named.</summary>
    /// <remarks>Without <paramref name="allowRemovals"/>, taking anything off the public site is a conflict.</remarks>
    Task<Result<CommerceRelease>> PublishAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        IReadOnlyCollection<Guid> editionIds,
        string note,
        bool allowRemovals,
        CancellationToken token);

    /// <summary>Makes an earlier release the live one; not found when the brand has no such unwithdrawn one.</summary>
    /// <remarks>The person and time are recorded; activating the live release again changes nothing.</remarks>
    Task<Result<CommerceReleaseSummary>> ActivateAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        Guid releaseId,
        CancellationToken token);

    /// <summary>Attaches a catalogue edition and its artifacts as the next draft revision.</summary>
    Task<Result<CommerceDraft>> AttachCatalogueEditionAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        CatalogueEdition edition,
        IReadOnlyList<CommerceBlob> blobs,
        CancellationToken token);

    /// <summary>Publishes like <see cref="PublishAsync"/>, also approving the locale's unnamed edition.</summary>
    Task<Result<CommerceRelease>> PublishCatalogueEditionAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        string locale,
        IReadOnlyCollection<Guid> editionIds,
        string note,
        bool allowRemovals,
        CancellationToken token);

    /// <summary>Withdraws an active release; invalid without a reason, not found, or a conflict when busy.</summary>
    Task<Result> WithdrawAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        Guid releaseId,
        string reason,
        CancellationToken token);

    /// <summary>Reads a slug's live release, or the named one; none when it is withdrawn or unknown.</summary>
    Task<CommerceRelease?> PublicAsync(string slug, Guid? releaseId, CancellationToken token);

    /// <summary>Reads a brand's media: its file, and its bytes unless the file is preferred and there.</summary>
    Task<CommerceBlob?> BlobAsync(Guid brandId, string sha256, bool preferFile, CancellationToken token);

    /// <summary>Finds an organization's brand media without its bytes; none when the brand lacks it.</summary>
    Task<CommerceBlob?> FindMediaAsync(Guid organizationId, Guid brandId, string sha256, CancellationToken token);

    /// <summary>
    /// Reads the WoD Files file holding a brand's media; none when the brand lacks it or PostgreSQL alone holds it.
    /// </summary>
    Task<string?> MediaFileAsync(Guid brandId, string sha256, CancellationToken token);

    /// <summary>Records a creative import; not found when the brand is unavailable.</summary>
    Task<Result<CreativeImport>> ImportCreativeAsync(
        Guid organizationId,
        string actor,
        CreativeImportInput input,
        CancellationToken token);

    /// <summary>Lists the brand's latest creative imports; not found when the brand is unavailable.</summary>
    Task<Result<IReadOnlyList<CreativeImport>>> CreativeImportsAsync(
        Guid organizationId,
        Guid brandId,
        CancellationToken token);
}
