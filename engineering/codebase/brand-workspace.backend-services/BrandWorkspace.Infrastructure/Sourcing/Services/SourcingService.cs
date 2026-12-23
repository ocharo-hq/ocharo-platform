using BrandWorkspace.Application.Access.Models;
using BrandWorkspace.Application.Files.Constants;
using BrandWorkspace.Application.Files.Models;
using BrandWorkspace.Application.Files.Services;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Application.Sourcing.Models;
using BrandWorkspace.Application.Sourcing.Repositories;
using BrandWorkspace.Domain.Sourcing.Models;
using BrandWorkspace.Infrastructure.Files.Services;
using Microsoft.Extensions.Logging;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace BrandWorkspace.Infrastructure.Sourcing.Services;

/// <summary>
/// Enforces membership roles and validation for suppliers, contacts and shared media. With WoD Files, an original
/// lands there once per organization and SHA-256 before its row is stored, and its 480 px variant serves as the
/// thumbnail (research/files-adoption.md #10, #13).
/// </summary>
public sealed partial class SourcingService(
    ISourcingRepository repository,
    SourcingValidationService validation,
    SourcingMediaInspector inspector,
    IDeskFileStore files,
    TimeProvider time,
    ILogger<SourcingService> logger)
{
    public const int NearDuplicateDistance = 6;

    /// <summary>Holds how long an answer about stored media waits for WoD Files.</summary>
    private static readonly TimeSpan ReferenceWait = TimeSpan.FromSeconds(10);

    public Task<ListPage<SupplierSummary>> GetSuppliersAsync(
        OrganizationAccess access,
        string? query,
        string? stage,
        int limit,
        int offset,
        CancellationToken token)
    {
        validation.Page(limit, offset);
        return repository.GetSuppliersAsync(
            access.OrganizationId,
            validation.Query(query),
            validation.StageFilter(stage),
            limit,
            offset,
            token);
    }

    public Task<Result<Supplier>> GetSupplierAsync(OrganizationAccess access, Guid supplierId, CancellationToken token)
    {
        return repository.GetSupplierAsync(access.OrganizationId, supplierId, token);
    }

    public Task<Result<Supplier>> CreateSupplierAsync(
        OrganizationAccess access,
        SupplierInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        return repository.CreateSupplierAsync(access.OrganizationId, access.UserId, null, input, token);
    }

    public Task<Result<Supplier>> UpdateSupplierAsync(
        OrganizationAccess access,
        Guid supplierId,
        int expectedRevision,
        SupplierInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.UpdateSupplierAsync(access.OrganizationId, supplierId, expectedRevision, input, token);
    }

    public Task<Result<SupplierPerson>> CreatePersonAsync(
        OrganizationAccess access,
        Guid supplierId,
        PersonInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        return repository.CreatePersonAsync(access.OrganizationId, access.UserId, supplierId, input, token);
    }

    public Task<Result<SupplierPerson>> UpdatePersonAsync(
        OrganizationAccess access,
        Guid personId,
        int expectedRevision,
        PersonInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.UpdatePersonAsync(access.OrganizationId, personId, expectedRevision, input, token);
    }

    public Task<Result> DeletePersonAsync(
        OrganizationAccess access,
        Guid personId,
        int expectedRevision,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.DeletePersonAsync(access.OrganizationId, personId, expectedRevision, token);
    }

    public Task<Result<ContactRoute>> CreateRouteAsync(
        OrganizationAccess access,
        Guid supplierId,
        RouteInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        return repository.CreateRouteAsync(access.OrganizationId, access.UserId, supplierId, input, token);
    }

    public Task<Result<ContactRoute>> UpdateRouteAsync(
        OrganizationAccess access,
        Guid routeId,
        int expectedRevision,
        RouteInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.UpdateRouteAsync(access.OrganizationId, routeId, expectedRevision, input, token);
    }

    public Task<Result> DeleteRouteAsync(
        OrganizationAccess access,
        Guid routeId,
        int expectedRevision,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.DeleteRouteAsync(access.OrganizationId, routeId, expectedRevision, token);
    }

    public Task<ListPage<SourcingMedia>> GetMediaAsync(
        OrganizationAccess access,
        Guid? supplierId,
        bool unassigned,
        int limit,
        int offset,
        CancellationToken token)
    {
        validation.Page(limit, offset);
        if (supplierId is not null && unassigned)
            throw DeskErrors.Invalid("Filter by a supplier or by the inbox, not both.").ToException();
        return repository.GetMediaAsync(access.OrganizationId, supplierId, unassigned, limit, offset, token);
    }

    public Task<SourcingMediaTotals> GetMediaTotalsAsync(OrganizationAccess access, CancellationToken token)
    {
        return repository.GetMediaTotalsAsync(access.OrganizationId, token);
    }

    public async Task<Result<SourcingMediaUpload>> UploadMediaAsync(
        OrganizationAccess access,
        string? fileName,
        byte[] bytes,
        Guid? supplierId,
        string? capture,
        string? caption,
        CancellationToken token)
    {
        RequireEditor(access);
        var validatedCapture = validation.Capture(capture);
        var name = validation.OriginalName(fileName);
        var validatedCaption = validation.Caption(caption);
        // A duplicate answers from its hash, before any decode.
        var sha256 = SourcingMediaInspector.Hash(bytes);
        if (await KeepMediaAsync(access, sha256, token) is { } existing)
            return Result<SourcingMediaUpload>.Ok(new SourcingMediaUpload(existing, true, []));
        var media = new NewSourcingMedia(
            supplierId,
            await inspector.InspectAsync(bytes, sha256, token),
            validatedCapture,
            name,
            validatedCaption,
            "Desk upload",
            null,
            null);
        return await StoreAsync(access, media, token);
    }

    /// <summary>
    /// Stores inspected media once per organization and reports existing items and near duplicates; invalid for a
    /// supplier outside the organization.
    /// </summary>
    public async Task<Result<SourcingMediaUpload>> StoreAsync(
        OrganizationAccess access,
        NewSourcingMedia media,
        CancellationToken token)
    {
        RequireEditor(access);
        if (await KeepMediaAsync(access, media.Content.Sha256, token) is { } existing)
            return Result<SourcingMediaUpload>.Ok(new SourcingMediaUpload(existing, true, []));
        // Before Files takes the bytes: a row refused after it has to give them back.
        if (media.SupplierId is { } supplierId
            && await repository.CheckSupplierAsync(access.OrganizationId, supplierId, token) is Result.Failure outside)
            return Result<SourcingMediaUpload>.Fail(outside.Error);
        Result<SourcingMediaUpload> created = files.IsEnabled
            ? await CreateWithFileAsync(access, media, token)
            : await repository.CreateMediaAsync(
                access.OrganizationId,
                access.UserId,
                media,
                null,
                Keep(access),
                token);
        if (created.IsFailure(out AppError? error, out var stored)) return Result<SourcingMediaUpload>.Fail(error);
        if (stored.Duplicate || media.Content.PerceptualHash is not { } hash)
            return Result<SourcingMediaUpload>.Ok(stored);
        IReadOnlyList<Guid> near = await repository.FindNearDuplicatesAsync(
            access.OrganizationId,
            hash,
            NearDuplicateDistance,
            stored.Media.Id,
            token);
        return Result<SourcingMediaUpload>.Ok(stored with { NearDuplicateIds = near });
    }

    /// <summary>Finds media the organization already holds and takes its Files reference again.</summary>
    /// <remarks>A crash inside a delete can leave a row whose reference is gone; Files would sweep it.</remarks>
    public Task<SourcingMedia?> KeepMediaAsync(OrganizationAccess access, string sha256, CancellationToken token)
    {
        RequireEditor(access);
        return repository.KeepMediaAsync(access.OrganizationId, sha256, KeepWhenReachable(access), token);
    }

    public Task<Result<SourcingMedia>> UpdateMediaAsync(
        OrganizationAccess access,
        Guid mediaId,
        int expectedRevision,
        MediaUpdateInput input,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.UpdateMediaAsync(access.OrganizationId, mediaId, expectedRevision, input, token);
    }

    public Task<Result<int>> AssignMediaAsync(
        OrganizationAccess access,
        IReadOnlyList<Guid>? mediaIds,
        Guid? supplierId,
        CancellationToken token)
    {
        RequireEditor(access);
        return repository.AssignMediaAsync(access.OrganizationId, validation.MediaIds(mediaIds), supplierId, token);
    }

    public Task<Result> DeleteMediaAsync(
        OrganizationAccess access,
        Guid mediaId,
        int expectedRevision,
        CancellationToken token)
    {
        RequireEditor(access);
        validation.Revision(expectedRevision);
        return repository.DeleteMediaAsync(
            access.OrganizationId,
            mediaId,
            expectedRevision,
            Release(access),
            token);
    }

    /// <summary>
    /// Opens an original for a route the browser loads directly (img, video, a new tab): a Files link when Files holds
    /// it, else its bytes.
    /// </summary>
    public async Task<Result<StoredContent>> OpenMediaAsync(
        OrganizationAccess access,
        Guid mediaId,
        CancellationToken token)
    {
        Result<SourcingMediaContent> read = await repository.GetMediaContentAsync(
            access.OrganizationId,
            mediaId,
            files.IsEnabled,
            token);
        if (read.IsFailure(out AppError? error, out var content)) return Result<StoredContent>.Fail(error);
        if (files.IsEnabled && content.FileId is { } fileId)
        {
            var link = await files.LinkAsync(fileId, null, download: false, token);
            return Result<StoredContent>.Ok(new StoredContent(content.ContentType, link, null));
        }
        if (content.Bytes is not { } bytes) return Result<StoredContent>.Fail(NoDeskFiles.Unreachable());
        return Result<StoredContent>.Ok(new StoredContent(content.ContentType, null, bytes));
    }

    /// <summary>Opens a thumbnail: the original's 480 px Files variant, or the WebP stored before Files.</summary>
    public async Task<Result<StoredContent>> OpenThumbnailAsync(
        OrganizationAccess access,
        Guid mediaId,
        CancellationToken token)
    {
        Result<SourcingThumbnail> read = await repository.GetMediaThumbnailAsync(
            access.OrganizationId,
            mediaId,
            files.IsEnabled,
            token);
        if (read.IsFailure(out AppError? error, out var thumbnail)) return Result<StoredContent>.Fail(error);
        if (files.IsEnabled && thumbnail.FileId is { } fileId)
        {
            var link = await files.LinkAsync(fileId, DeskFiles.ThumbnailWidth, download: false, token);
            return Result<StoredContent>.Ok(new StoredContent("image/webp", link, null));
        }
        if (thumbnail.Bytes is not { } bytes) return Result<StoredContent>.Fail(NoDeskFiles.Unreachable());
        return Result<StoredContent>.Ok(new StoredContent("image/webp", null, bytes));
    }

    /// <summary>Stores an original in WoD Files, then its row; once Files has it, the caller may leave.</summary>
    /// <remarks>Without its row nothing would ever release the file, so its reference is given back.</remarks>
    private async Task<Result<SourcingMediaUpload>> CreateWithFileAsync(
        OrganizationAccess access,
        NewSourcingMedia media,
        CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        var content = media.Content;
        // A person's upload goes with their exchanged token, the import CLI with Desk's own.
        var file = await files.StoreAsync(
            content.Bytes,
            DeskFiles.Name(content.Sha256, content.ContentType),
            content.ContentType,
            DeskFileReference.SourcingMedia(access.OrganizationId, content.Sha256),
            CancellationToken.None);
        var isStored = false;
        try
        {
            Result<SourcingMediaUpload> created = await repository.CreateMediaAsync(
                access.OrganizationId,
                access.UserId,
                media,
                file.Id,
                Keep(access),
                CancellationToken.None);
            isStored = !created.IsFailure(out _, out _);
            return created;
        }
        finally
        {
            if (!isStored) await GiveBackAsync(access, file.Id, content.Sha256);
        }
    }

    /// <summary>Releases a file no media holds; its failure is logged, for the upload answers its own.</summary>
    private async Task GiveBackAsync(OrganizationAccess access, string fileId, string sha256)
    {
        try
        {
            await repository.ReleaseUnheldAsync(
                access.OrganizationId,
                sha256,
                fileId,
                Release(access),
                CancellationToken.None);
        }
        catch (Exception exception)
        {
            LogReferenceLeft(exception, sha256);
        }
    }

    /// <summary>Attaches the organization's reference to a media file; without Files there is none.</summary>
    private SourcingFileAction Keep(OrganizationAccess access) => (fileId, sha256, token) => files.IsEnabled
        ? files.AttachAsync(fileId, DeskFileReference.SourcingMedia(access.OrganizationId, sha256), token)
        : Task.CompletedTask;

    /// <summary>Gives the organization's reference to a media file back.</summary>
    private SourcingFileAction Release(OrganizationAccess access) => (fileId, sha256, token) =>
        files.DetachAsync(fileId, DeskFileReference.SourcingMedia(access.OrganizationId, sha256), token);

    /// <summary>Attaches the reference as <see cref="Keep"/> does; a Files that is down holds no answer back.</summary>
    /// <remarks>Only a file that is gone still refuses: the stored row has no bytes to answer for.</remarks>
    private SourcingFileAction KeepWhenReachable(OrganizationAccess access) => async (fileId, sha256, token) =>
    {
        using var limit = new CancellationTokenSource(ReferenceWait, time);
        using var wait = CancellationTokenSource.CreateLinkedTokenSource(token, limit.Token);
        try
        {
            await Keep(access)(fileId, sha256, wait.Token);
        }
        catch (AppException exception) when (exception.Error.Type != AppErrorType.NotFound)
        {
            LogReferenceNotTaken(sha256, exception.Error.Type.ToString());
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            LogReferenceNotTaken(sha256, "no answer");
        }
    };

    [LoggerMessage(EventId = 8360, Level = LogLevel.Warning,
        Message = "WoD Files took no reference to stored media {Sha256} ({Reason}); its next upload tries again")]
    private partial void LogReferenceNotTaken(string sha256, string reason);

    [LoggerMessage(EventId = 8361, Level = LogLevel.Warning,
        Message = "WoD Files may still hold {Sha256} for media that was not stored; its next upload takes it over")]
    private partial void LogReferenceLeft(Exception exception, string sha256);

    private static void RequireEditor(OrganizationAccess access)
    {
        if (!access.CanEdit) throw DeskErrors.Forbidden("An editor or owner role is required.").ToException();
    }
}
