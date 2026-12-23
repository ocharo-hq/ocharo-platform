using System.Data.Common;
using System.Security.Cryptography;
using System.Text.Json;
using BrandWorkspace.Application.Commerce.Models;
using BrandWorkspace.Application.Commerce.Repositories;
using BrandWorkspace.Application.Commerce.Services;
using BrandWorkspace.Application.Foundation.Constants;
using BrandWorkspace.Application.Foundation.Errors;
using BrandWorkspace.Application.Foundation.Models;
using BrandWorkspace.Domain.Commerce.Models;
using BrandWorkspace.Persistence.Commerce.Serializers;
using Dapper;
using Microsoft.Extensions.Caching.Memory;
using Npgsql;
using WoD.Sdk.Beta.Be.Data.Abstractions;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace BrandWorkspace.Persistence.Commerce.Repositories;

/// <summary>Accesses brands' serialized commerce drafts and immutable releases within their organization.</summary>
public sealed class CommerceRepository(IDbConnectionFactory connectionFactory, TimeProvider time, ICommerceRules rules)
    : ICommerceRepository
{
    /// <summary>Holds the read of a brand's releases without their snapshots; a caller adds its conditions.</summary>
    private const string ReleaseSummaries =
        """
        SELECT r.id,r.brand_id,r.revision,r.source_revision,r.published_at,r.note,r.withdrawn_at,r.activated_at,
            u."DisplayName" AS activated_by,r.id IS NOT DISTINCT FROM p.active_release_id AS is_live
        FROM commerce.releases r
        JOIN commerce.profiles p ON p.organization_id=r.organization_id AND p.brand_id=r.brand_id
        LEFT JOIN access.users u ON u.id=r.activated_by
        WHERE r.organization_id=@organizationId AND r.brand_id=@brandId
        """;

    private const int MaximumBlobBytes = 15 * 1024 * 1024;

    private const int MaximumEditionBlobBytes = 64 * 1024 * 1024;

    /// <summary>Holds the longest stored draft, in characters of its JSON.</summary>
    private const int MaximumSnapshotLength = 4_000_000;

    /// <summary>Holds how many removals a refusal's text names; its <c>removed</c> member lists them all.</summary>
    private const int MaximumNamedRemovals = 10;

    /// <summary>Holds how often a withdrawal runs when PostgreSQL ends it to resolve a deadlock.</summary>
    private const int WithdrawalAttempts = 3;

    private static readonly JsonSerializerOptions Json = CommerceJson.Options;

    /// <summary>Holds parsed release snapshots, which never change, bounded by the characters of their JSON.</summary>
    private readonly MemoryCache releaseSnapshots = new(new MemoryCacheOptions { SizeLimit = 16_000_000 });

    public async Task<Result<CommerceDraftLookup>> GetAsync(Guid organizationId, Guid brandId, CancellationToken token)
    {
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        if (await BrandMissingAsync(connection, null, organizationId, brandId, false, token) is { } missing)
            return Result<CommerceDraftLookup>.Fail(missing);
        CommerceDraft? draft = await ReadAsync(connection, null, organizationId, brandId, token);
        return Result<CommerceDraftLookup>.Ok(new CommerceDraftLookup(draft));
    }

    public async Task<Result<CommerceDraft>> SaveAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        CommerceSnapshot snapshot,
        IReadOnlyList<CommerceBlob> blobs,
        bool owner,
        CancellationToken token,
        bool preserveImportedPrices = false)
    {
        const string slugSql =
            "SELECT public_slug FROM commerce.profiles WHERE organization_id=@organizationId AND brand_id=@brandId";
        if (snapshot is null) return Result<CommerceDraft>.Fail(DeskErrors.Invalid("Brand identity is required."));
        // Generic edits cannot create, replace, approve, or erase server-owned artifacts.
        snapshot = snapshot with { CatalogueEditions = [] };
        rules.Validate(snapshot);
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await using DbTransaction transaction = await connection.BeginTransactionAsync(token);
        if (await BrandMissingAsync(connection, transaction, organizationId, brandId, true, token) is { } missing)
            return Result<CommerceDraft>.Fail(missing);
        CommerceDraft? previous = await ReadAsync(connection, transaction, organizationId, brandId, token);
        var current = previous?.Revision ?? 0;
        if (current != expectedRevision)
        {
            return Result<CommerceDraft>.Fail(DeskErrors.StaleRevision(
                "The draft changed. Reload before saving.",
                current,
                await SavedSinceAsync(connection, transaction, organizationId, brandId, expectedRevision, token)));
        }
        string? assigned = await connection.ExecuteScalarAsync<string?>(
            Command(slugSql, new { organizationId, brandId }, transaction, token));
        if (assigned is not null && assigned != snapshot.Slug)
            return Result<CommerceDraft>.Fail(DeskErrors.Conflict("The public slug is fixed after its first release."));
        snapshot = snapshot with
        {
            CatalogueEditions = previous?.Snapshot.CatalogueEditions ?? [],
            Products = snapshot.Products.Select(item =>
            {
                var old = previous?.Snapshot.Products.FirstOrDefault(p => p.Document.Id == item.Document.Id);
                return item with
                {
                    Translations = item.Translations ?? old?.Translations,
                    MediaGroups = item.MediaGroups ?? old?.MediaGroups
                };
            }).ToArray()
        };
        if (!preserveImportedPrices) rules.ValidateEditedPrices(snapshot, previous?.Snapshot);
        if (!owner) snapshot = rules.RestrictEditorApprovals(snapshot, previous?.Snapshot);
        snapshot = snapshot with
        {
            Products = snapshot.Products.Select(product =>
            {
                var old = previous?.Snapshot.Products.FirstOrDefault(x => x.Document.Id == product.Document.Id);
                var before = old is null
                    ? null
                    : JsonSerializer.Serialize(new { old.Document, old.Translations, old.MediaGroups }, Json);
                var after = JsonSerializer.Serialize(
                    new { product.Document, product.Translations, product.MediaGroups },
                    Json);
                var same = old is not null && before == after;
                return product with
                {
                    Revision = old is null ? 1 : same ? old.Revision : checked(old.Revision + 1),
                    SourceRevision = old?.SourceRevision ?? product.SourceRevision
                };
            }).ToArray()
        };
        Result<CommerceDraft> result = await WriteDraftAsync(
            connection,
            transaction,
            new DraftWrite(organizationId, actor, brandId, expectedRevision, snapshot),
            blobs,
            MaximumBlobBytes,
            token);
        if (result.IsSuccess) await transaction.CommitAsync(token);
        return result;
    }

    public async Task<Result<CommerceDraft>> AttachCatalogueEditionAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        CatalogueEdition edition,
        IReadOnlyList<CommerceBlob> blobs,
        CancellationToken token)
    {
        if (edition.ApprovedForPublication)
            return Invalid<CommerceDraft>("New catalogue editions require explicit owner approval.");
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await using DbTransaction transaction = await connection.BeginTransactionAsync(token);
        if (await BrandMissingAsync(connection, transaction, organizationId, brandId, true, token) is { } missing)
            return Result<CommerceDraft>.Fail(missing);
        if (await ReadAsync(connection, transaction, organizationId, brandId, token) is not { } draft)
            return Result<CommerceDraft>.Fail(DeskErrors.NotFound("Save the brand draft first."));
        if (draft.Revision != expectedRevision)
        {
            return Result<CommerceDraft>.Fail(
                DeskErrors.Conflict("The draft changed. Reload before attaching the edition."));
        }
        var pageProducts = edition.Pages.SelectMany(p => p.ProductIds);
        if (!pageProducts.All(id => draft.Snapshot.Products.Any(p => p.Document.Id == id)))
            return Invalid<CommerceDraft>("Catalogue pages must refer to products in this brand.");
        if (!rules.EditionEligible(edition, draft.Snapshot) && edition.IsActive)
            return Invalid<CommerceDraft>("Catalogue products changed approval. Prepare the catalogue again.");
        var expectedHashes = EditionHashes(edition).ToHashSet();
        if (!blobs.Select(b => b.Sha256).ToHashSet().SetEquals(expectedHashes))
            return Invalid<CommerceDraft>("Provide every catalogue artifact and no extra files.");
        var existing = draft.Snapshot.CatalogueEditions
            .FirstOrDefault(e => e.Locale == edition.Locale && e.Slug == edition.Slug);
        if (edition.Slug is not null && existing is not null && existing.SourceDesignId != edition.SourceDesignId)
        {
            return Invalid<CommerceDraft>(
                "This catalogue name and language already belong to another saved document. Choose a different slug.");
        }
        if (existing is not null
            && existing.SourceDesignId == edition.SourceDesignId
            && existing.SourceRevision == edition.SourceRevision
            && existing.PdfSha256 == edition.PdfSha256
            && JsonSerializer.Serialize(existing.Pages, Json) == JsonSerializer.Serialize(edition.Pages, Json)
            && JsonSerializer.Serialize(existing.Web, Json) == JsonSerializer.Serialize(edition.Web, Json)
            && existing.IsActive == edition.IsActive
            && existing.Description == edition.Description)
            return Result<CommerceDraft>.Ok(draft);
        // A renamed catalogue replaces its old name in the same language; a design's other languages stay.
        var snapshot = draft.Snapshot with
        {
            CatalogueEditions = draft.Snapshot.CatalogueEditions
                .Where(e => (e.Locale != edition.Locale || e.Slug != edition.Slug)
                    && (edition.Slug is null || e.Locale != edition.Locale
                        || e.SourceDesignId != edition.SourceDesignId))
                .Append(edition)
                .ToArray()
        };
        Result<CommerceDraft> result = await WriteDraftAsync(
            connection,
            transaction,
            new DraftWrite(organizationId, actor, brandId, expectedRevision, snapshot),
            blobs,
            MaximumEditionBlobBytes,
            token);
        if (result.IsSuccess) await transaction.CommitAsync(token);
        return result;
    }

    public Task<Result<CommerceRelease>> PublishCatalogueEditionAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        string locale,
        IReadOnlyCollection<Guid> editionIds,
        string note,
        bool allowRemovals,
        CancellationToken token)
    {
        return PublishDraftAsync(
            new DraftWrite(organizationId, actor, brandId, expectedRevision, null),
            locale,
            editionIds,
            note,
            allowRemovals,
            token);
    }

    public async Task<Result<ListPage<CommerceReleaseSummary>>> ReleasesAsync(
        Guid organizationId,
        Guid brandId,
        int limit,
        int offset,
        CancellationToken token)
    {
        const string countSql =
            """
            SELECT count(*)::int FROM commerce.releases
            WHERE organization_id=@organizationId AND brand_id=@brandId
            """;
        const string sql = $"{ReleaseSummaries} ORDER BY r.revision DESC LIMIT @limit OFFSET @offset";
        var parameters = new { organizationId, brandId, limit, offset };
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        if (await BrandMissingAsync(connection, null, organizationId, brandId, false, token) is { } missing)
            return Result<ListPage<CommerceReleaseSummary>>.Fail(missing);
        int total = await connection.ExecuteScalarAsync<int>(Command(countSql, parameters, null, token));
        IEnumerable<ReleaseRow> rows = await connection.QueryAsync<ReleaseRow>(Command(sql, parameters, null, token));
        return Result<ListPage<CommerceReleaseSummary>>.Ok(
            new ListPage<CommerceReleaseSummary>(rows.Select(row => row.ToSummary()).ToList(), total));
    }

    public async Task<Result<CommerceRelease>> ReleaseAsync(
        Guid organizationId,
        Guid brandId,
        Guid releaseId,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT r.id,r.brand_id,r.revision,r.source_revision,r.published_at,r.note,r.snapshot::text,r.withdrawn_at,
                r.id IS NOT DISTINCT FROM p.active_release_id AS is_live
            FROM commerce.releases r
            JOIN commerce.profiles p ON p.organization_id=r.organization_id AND p.brand_id=r.brand_id
            WHERE r.organization_id=@organizationId AND r.brand_id=@brandId AND r.id=@releaseId
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        ReleaseRow? row = await connection.QueryFirstOrDefaultAsync<ReleaseRow>(
            Command(sql, new { organizationId, brandId, releaseId }, null, token));
        return row is null
            ? Result<CommerceRelease>.Fail(DeskErrors.NotFound("Release unavailable."))
            : Result<CommerceRelease>.Ok(row.ToRelease());
    }

    public Task<Result<CommerceRelease>> PublishAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        int expectedRevision,
        IReadOnlyCollection<Guid> editionIds,
        string note,
        bool allowRemovals,
        CancellationToken token)
    {
        return PublishDraftAsync(
            new DraftWrite(organizationId, actor, brandId, expectedRevision, null),
            null,
            editionIds,
            note,
            allowRemovals,
            token);
    }

    public async Task<Result<CommerceReleaseSummary>> ActivateAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        Guid releaseId,
        CancellationToken token)
    {
        const string releaseSql = $"{ReleaseSummaries} AND r.id=@releaseId AND r.withdrawn_at IS NULL";
        const string recordSql =
            """
            UPDATE commerce.releases SET activated_at=@now,activated_by=@actor
            WHERE organization_id=@organizationId AND brand_id=@brandId AND id=@releaseId
            """;
        const string headSql =
            """
            UPDATE commerce.profiles SET active_release_id=@releaseId
            WHERE organization_id=@organizationId AND brand_id=@brandId
            """;
        var target = new { organizationId, brandId, releaseId, now = time.GetUtcNow(), actor };
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await using DbTransaction transaction = await connection.BeginTransactionAsync(token);
        if (await BrandMissingAsync(connection, transaction, organizationId, brandId, true, token) is { } missing)
            return Result<CommerceReleaseSummary>.Fail(missing);
        ReleaseRow? row = await connection.QueryFirstOrDefaultAsync<ReleaseRow>(
            Command(releaseSql, target, transaction, token));
        if (row is null) return Result<CommerceReleaseSummary>.Fail(DeskErrors.NotFound("Release unavailable."));
        // A repeated request finds the release live and keeps the first one's person and time.
        if (row.IsLive) return Result<CommerceReleaseSummary>.Ok(row.ToSummary());
        await connection.ExecuteAsync(Command(recordSql, target, transaction, token));
        await connection.ExecuteAsync(Command(headSql, target, transaction, token));
        row = await connection.QueryFirstAsync<ReleaseRow>(Command(releaseSql, target, transaction, token));
        await transaction.CommitAsync(token);
        return Result<CommerceReleaseSummary>.Ok(row.ToSummary());
    }

    public async Task<Result> WithdrawAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        Guid releaseId,
        string reason,
        CancellationToken token)
    {
        if (!Reason(reason))
            return Result.Fail(DeskErrors.Invalid("A withdrawal reason is required."));
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await WithdrawOnceAsync(organizationId, actor, brandId, releaseId, reason, token);
            }
            catch (PostgresException exception) when (exception.SqlState
                is PostgresErrorCodes.DeadlockDetected or PostgresErrorCodes.SerializationFailure)
            {
                // PostgreSQL rolled the whole attempt back, so running it again is safe.
                if (attempt == WithdrawalAttempts)
                    return Result.Fail(DeskErrors.Conflict("The brand is busy. Withdraw the release again shortly."));
            }
        }
    }

    public async Task<CommerceRelease?> PublicAsync(string slug, Guid? releaseId, CancellationToken token)
    {
        const string sql =
            """
            SELECT r.id,r.brand_id,r.revision,r.source_revision,r.published_at,r.note,r.withdrawn_at,
                r.id IS NOT DISTINCT FROM p.active_release_id AS is_live
            FROM commerce.releases r
            JOIN commerce.profiles p ON p.organization_id=r.organization_id AND p.brand_id=r.brand_id
            WHERE p.public_slug=@slug
                AND r.id=COALESCE(@releaseId::uuid,p.active_release_id)
                AND r.withdrawn_at IS NULL
            """;
        const string snapshotSql = "SELECT snapshot::text FROM commerce.releases WHERE id=@id";
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        ReleaseRow? row = await connection.QueryFirstOrDefaultAsync<ReleaseRow>(
            Command(sql, new { slug, releaseId }, null, token));
        if (row is null) return null;
        if (!releaseSnapshots.TryGetValue(row.Id, out CommerceSnapshot? snapshot))
        {
            var json = await connection.ExecuteScalarAsync<string>(
                Command(snapshotSql, new { id = row.Id }, null, token));
            snapshot = JsonSerializer.Deserialize<CommerceSnapshot>(json!, Json)!;
            releaseSnapshots.Set(row.Id, snapshot, new MemoryCacheEntryOptions { Size = json!.Length });
        }
        return row.ToRelease(snapshot!);
    }

    public async Task<CommerceBlob?> BlobAsync(
        Guid brandId,
        string sha256,
        bool preferFile,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT content_type,CASE WHEN file_id IS NULL OR NOT @preferFile THEN bytes END AS bytes,file_id
            FROM commerce.media WHERE brand_id=@brandId AND sha256=@sha256
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        BlobRow? row = await connection.QueryFirstOrDefaultAsync<BlobRow>(
            Command(sql, new { brandId, sha256, preferFile }, null, token));
        return row is null ? null : new CommerceBlob(sha256, row.ContentType, row.Bytes ?? [], row.FileId);
    }

    public async Task<CommerceBlob?> FindMediaAsync(
        Guid organizationId,
        Guid brandId,
        string sha256,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT m.content_type,m.file_id
            FROM commerce.media m
            JOIN preparation.brands b ON b.id=m.brand_id
            WHERE b.organization_id=@organizationId AND m.brand_id=@brandId AND m.sha256=@sha256
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        BlobRow? row = await connection.QueryFirstOrDefaultAsync<BlobRow>(
            Command(sql, new { organizationId, brandId, sha256 }, null, token));
        return row is null ? null : new CommerceBlob(sha256, row.ContentType, [], row.FileId);
    }

    public async Task<string?> MediaFileAsync(Guid brandId, string sha256, CancellationToken token)
    {
        const string sql = "SELECT file_id FROM commerce.media WHERE brand_id=@brandId AND sha256=@sha256";
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        return await connection.ExecuteScalarAsync<string?>(Command(sql, new { brandId, sha256 }, null, token));
    }

    public async Task<Result<CreativeImport>> ImportCreativeAsync(
        Guid organizationId,
        string actor,
        CreativeImportInput input,
        CancellationToken token)
    {
        const string sql =
            """
            INSERT INTO commerce.creative_imports(organization_id,id,brand_id,actor,created_at,snapshot)
            VALUES(@organizationId,@id,@brandId,@actor,@createdAt,@snapshot::jsonb)
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        if (await BrandMissingAsync(connection, null, organizationId, input.BrandId, false, token) is { } missing)
            return Result<CreativeImport>.Fail(missing);
        var result = new CreativeImport(Guid.NewGuid(), time.GetUtcNow(), "unreviewed", input);
        var parameters = new
        {
            organizationId,
            id = result.Id,
            brandId = input.BrandId,
            actor,
            createdAt = result.CreatedAt,
            snapshot = JsonSerializer.Serialize(input, Json),
        };
        await connection.ExecuteAsync(Command(sql, parameters, null, token));
        return Result<CreativeImport>.Ok(result);
    }

    public async Task<Result<IReadOnlyList<CreativeImport>>> CreativeImportsAsync(
        Guid organizationId,
        Guid brandId,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT id,created_at,snapshot::text FROM commerce.creative_imports
            WHERE organization_id=@organizationId AND brand_id=@brandId
            ORDER BY created_at DESC LIMIT 100
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        if (await BrandMissingAsync(connection, null, organizationId, brandId, false, token) is { } missing)
            return Result<IReadOnlyList<CreativeImport>>.Fail(missing);
        IEnumerable<CreativeImportRow> rows = await connection.QueryAsync<CreativeImportRow>(
            Command(sql, new { organizationId, brandId }, null, token));
        List<CreativeImport> imports = rows
            .Select(row => new CreativeImport(
                row.Id,
                row.CreatedAt,
                "unreviewed",
                JsonSerializer.Deserialize<CreativeImportInput>(row.Snapshot, Json)!))
            .ToList();
        return Result<IReadOnlyList<CreativeImport>>.Ok(imports);
    }

    /// <summary>Withdraws a release and clears the brand's head in one transaction.</summary>
    private async Task<Result> WithdrawOnceAsync(
        Guid organizationId,
        string actor,
        Guid brandId,
        Guid releaseId,
        string reason,
        CancellationToken token)
    {
        const string withdrawSql =
            """
            UPDATE commerce.releases SET withdrawn_at=@now,withdrawn_by=@actor,withdrawal_reason=@reason
            WHERE organization_id=@organizationId AND brand_id=@brandId AND id=@releaseId AND withdrawn_at IS NULL
            """;
        const string headSql =
            """
            UPDATE commerce.profiles SET active_release_id=NULL
            WHERE organization_id=@organizationId AND brand_id=@brandId AND active_release_id=@releaseId
            """;
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await using DbTransaction transaction = await connection.BeginTransactionAsync(token);
        if (await BrandMissingAsync(connection, transaction, organizationId, brandId, true, token) is { } missing)
            return Result.Fail(missing);
        var withdrawal = new { organizationId, brandId, releaseId, now = time.GetUtcNow(), actor, reason };
        if (await connection.ExecuteAsync(Command(withdrawSql, withdrawal, transaction, token)) != 1)
            return Result.Fail(DeskErrors.NotFound("Active release unavailable."));
        await connection.ExecuteAsync(Command(headSql, new { organizationId, brandId, releaseId }, transaction, token));
        await transaction.CommitAsync(token);
        return Result.Ok();
    }

    /// <summary>Publishes the draft, first approving the named editions its owner has not approved yet.</summary>
    /// <param name="target">The brand, actor and revision the owner saw.</param>
    /// <param name="locale">The language whose unnamed edition is approved too, if any.</param>
    /// <param name="editionIds">The editions to approve.</param>
    /// <param name="note">The reason for publishing.</param>
    /// <param name="allowRemovals">Whether what the live release serves may leave the public site.</param>
    /// <param name="token">The token that cancels the publish.</param>
    private async Task<Result<CommerceRelease>> PublishDraftAsync(
        DraftWrite target,
        string? locale,
        IReadOnlyCollection<Guid> editionIds,
        string note,
        bool allowRemovals,
        CancellationToken token)
    {
        if (!Reason(note))
            return Invalid<CommerceRelease>("Record the reason for publishing (maximum 1000 characters).");
        await using var connection = await connectionFactory.CreateOpenAsync(token);
        await using DbTransaction transaction = await connection.BeginTransactionAsync(token);
        if (await BrandMissingAsync(connection, transaction, target.OrganizationId, target.BrandId, true, token)
            is { } missing)
            return Result<CommerceRelease>.Fail(missing);
        if (await ReadAsync(connection, transaction, target.OrganizationId, target.BrandId, token) is not { } draft)
            return Result<CommerceRelease>.Fail(DeskErrors.NotFound("Save the brand draft first."));
        if (draft.Revision != target.ExpectedRevision)
            return Result<CommerceRelease>.Fail(DeskErrors.Conflict("The draft changed. Review the latest revision."));
        var named = editionIds.ToHashSet();
        var ofLocale = draft.Snapshot.CatalogueEditions
            .FirstOrDefault(e => locale is not null && e.Locale == locale && e.Slug is null);
        if (locale is not null && ofLocale is null)
        {
            return Result<CommerceRelease>.Fail(
                DeskErrors.NotFound("Attach a saved catalogue edition for this language first."));
        }
        if (ofLocale is not null) named.Add(ofLocale.Id);
        var chosen = draft.Snapshot.CatalogueEditions.Where(e => named.Contains(e.Id)).ToArray();
        if (chosen.Length != named.Count)
        {
            return Result<CommerceRelease>.Fail(DeskErrors.NotFound(
                "The draft holds no such catalogue edition; it may have been prepared again. Reload the draft."));
        }
        if (chosen.FirstOrDefault(e => !rules.EditionPublishable(e, draft.Snapshot)) is { } refused)
        {
            return Invalid<CommerceRelease>(
                $"The edition '{refused.Slug ?? refused.Title}' ({refused.Locale}) contains inactive or unconfirmed "
                + "products. Prepare a new edition after reviewing its language.");
        }
        if (chosen.Any(e => !e.ApprovedForPublication))
        {
            var approved = draft.Snapshot with
            {
                CatalogueEditions = draft.Snapshot.CatalogueEditions
                    .Select(e => named.Contains(e.Id) ? e with { ApprovedForPublication = true } : e)
                    .ToArray()
            };
            Result<CommerceDraft> written = await WriteDraftAsync(
                connection,
                transaction,
                target with { Snapshot = approved },
                [],
                MaximumBlobBytes,
                token);
            if (written.IsFailure(out AppError? error, out var approvedDraft))
                return Result<CommerceRelease>.Fail(error);
            draft = approvedDraft;
        }
        Result<CommerceRelease> release = await WriteReleaseAsync(
            connection,
            transaction,
            target with { ExpectedRevision = draft.Revision, Snapshot = draft.Snapshot },
            note,
            allowRemovals,
            token);
        if (release.IsSuccess) await transaction.CommitAsync(token);
        return release;
    }

    /// <summary>Appends the next draft revision, storing any new media, inside the caller's transaction.</summary>
    private async Task<Result<CommerceDraft>> WriteDraftAsync(
        DbConnection connection,
        DbTransaction transaction,
        DraftWrite draft,
        IReadOnlyList<CommerceBlob> blobs,
        int maximumBlobBytes,
        CancellationToken token)
    {
        const string profileSql =
            """
            INSERT INTO commerce.profiles(organization_id,brand_id,current_revision,updated_at)
            VALUES(@organizationId,@brandId,@revision,@now)
            ON CONFLICT(organization_id,brand_id) DO UPDATE SET current_revision=@revision,updated_at=@now
            """;
        const string fileSql =
            """
            INSERT INTO commerce.media(brand_id,sha256,content_type,file_id)
            VALUES(@brandId,@sha256,@contentType,@fileId)
            ON CONFLICT(brand_id,sha256) DO UPDATE SET file_id=COALESCE(commerce.media.file_id,EXCLUDED.file_id)
            """;
        const string bytesSql =
            """
            INSERT INTO commerce.media(brand_id,sha256,content_type,bytes)
            VALUES(@brandId,@sha256,@contentType,@bytes) ON CONFLICT DO NOTHING
            """;
        const string revisionSql =
            """
            INSERT INTO commerce.revisions(organization_id,brand_id,revision,snapshot,actor,created_at)
            VALUES(@organizationId,@brandId,@revision,@snapshot::jsonb,@actor,@now)
            """;
        var snapshot = draft.Snapshot!;
        rules.Validate(snapshot);
        // Measured as stored: the options that write it leave every script's letters unescaped.
        var json = JsonSerializer.Serialize(snapshot, Json);
        if (json.Length > MaximumSnapshotLength) return Invalid<CommerceDraft>("Draft is too large.");
        var revision = checked(draft.ExpectedRevision + 1);
        var now = time.GetUtcNow();
        var profile = new { organizationId = draft.OrganizationId, brandId = draft.BrandId, revision, now };
        await connection.ExecuteAsync(Command(profileSql, profile, transaction, token));
        foreach (var blob in blobs)
        {
            if (blob.FileId is { } fileId)
            {
                // WoD Files holds the bytes, checked before upload; a row stored before Files takes the file in place.
                if (!rules.IsHash(blob.Sha256))
                    return Invalid<CommerceDraft>("Imported media bytes do not match their hash.");
                var file = new
                {
                    brandId = draft.BrandId,
                    sha256 = blob.Sha256,
                    contentType = blob.ContentType,
                    fileId,
                };
                await connection.ExecuteAsync(Command(fileSql, file, transaction, token));
                continue;
            }
            if (blob.Bytes.Length <= 0
                || blob.Bytes.Length > maximumBlobBytes
                || blob.Sha256 != Convert.ToHexStringLower(SHA256.HashData(blob.Bytes)))
                return Invalid<CommerceDraft>("Imported media bytes do not match their hash.");
            var stored = new
            {
                brandId = draft.BrandId,
                sha256 = blob.Sha256,
                contentType = blob.ContentType,
                bytes = blob.Bytes,
            };
            await connection.ExecuteAsync(Command(bytesSql, stored, transaction, token));
        }
        var entry = new
        {
            organizationId = draft.OrganizationId,
            brandId = draft.BrandId,
            revision,
            snapshot = json,
            actor = draft.Actor,
            now,
        };
        await connection.ExecuteAsync(Command(revisionSql, entry, transaction, token));
        return Result<CommerceDraft>.Ok(new CommerceDraft(draft.BrandId, revision, snapshot, now));
    }

    /// <summary>Publishes the draft revision as the brand's active release, inside the caller's transaction.</summary>
    private async Task<Result<CommerceRelease>> WriteReleaseAsync(
        DbConnection connection,
        DbTransaction transaction,
        DraftWrite draft,
        string note,
        bool allowRemovals,
        CancellationToken token)
    {
        const string mediaSql =
            "SELECT count(*)::int FROM commerce.media WHERE brand_id=@brandId AND sha256 = ANY(@hashes)";
        const string liveSql =
            """
            SELECT r.snapshot::text FROM commerce.profiles p
            JOIN commerce.releases r ON r.id=p.active_release_id AND r.withdrawn_at IS NULL
            WHERE p.organization_id=@organizationId AND p.brand_id=@brandId
            """;
        const string duplicateSql =
            """
            SELECT r.revision,r.id IS NOT DISTINCT FROM p.active_release_id AS is_live
            FROM commerce.releases r
            JOIN commerce.profiles p ON p.organization_id=r.organization_id AND p.brand_id=r.brand_id
            WHERE r.organization_id=@organizationId AND r.brand_id=@brandId AND r.source_revision=@sourceRevision
                AND r.withdrawn_at IS NULL
            ORDER BY is_live DESC, r.revision DESC LIMIT 1
            """;
        const string versionSql =
            """
            SELECT COALESCE(MAX(revision),0)+1 FROM commerce.releases
            WHERE organization_id=@organizationId AND brand_id=@brandId
            """;
        const string headSql =
            """
            UPDATE commerce.profiles SET public_slug=@slug,active_release_id=@releaseId
            WHERE organization_id=@organizationId AND brand_id=@brandId
            """;
        const string releaseSql =
            """
            INSERT INTO commerce.releases(
                id,organization_id,brand_id,revision,source_revision,snapshot,note,actor,published_at)
            VALUES(
                @releaseId,@organizationId,@brandId,@revision,@sourceRevision,@snapshot::jsonb,@note,@actor,
                @publishedAt)
            """;
        var snapshot = draft.Snapshot!;
        var organizationId = draft.OrganizationId;
        var brandId = draft.BrandId;
        var sourceRevision = draft.ExpectedRevision;
        rules.Validate(snapshot);
        var hashes = rules.ApprovedHashes(snapshot)
            .Concat(snapshot.CatalogueEditions.Where(e => e.ApprovedForPublication).SelectMany(EditionHashes))
            .Distinct()
            .ToArray();
        int stored = await connection.ExecuteScalarAsync<int>(
            Command(mediaSql, new { brandId, hashes }, transaction, token));
        if (stored != hashes.Length)
            return Invalid<CommerceRelease>("Approved image bytes are missing; attach the image before publishing.");
        HeldRevisionRow? held = await connection.QueryFirstOrDefaultAsync<HeldRevisionRow>(
            Command(duplicateSql, new { organizationId, brandId, sourceRevision }, transaction, token));
        if (held is not null)
        {
            return Result<CommerceRelease>.Fail(DeskErrors.Conflict(held.IsLive
                ? $"Release {held.Revision} of this draft revision is already live."
                : $"Release {held.Revision} already holds this draft revision and is not live; activate it instead."));
        }
        if (!allowRemovals
            && await connection.ExecuteScalarAsync<string?>(
                Command(liveSql, new { organizationId, brandId }, transaction, token)) is { } live
            && rules.Removals(JsonSerializer.Deserialize<CommerceSnapshot>(live, Json)!, snapshot) is
            {
                Names.Count: > 0,
            } removals)
            return Result<CommerceRelease>.Fail(WouldRemove(removals));
        var revision = await connection.ExecuteScalarAsync<int>(
            Command(versionSql, new { organizationId, brandId }, transaction, token));
        var release = new CommerceRelease(
            Guid.NewGuid(),
            brandId,
            revision,
            sourceRevision,
            time.GetUtcNow(),
            note.Trim(),
            snapshot,
            IsLive: true);
        try
        {
            var head = new { organizationId, brandId, slug = snapshot.Slug, releaseId = release.Id };
            await connection.ExecuteAsync(Command(headSql, head, transaction, token));
        }
        catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            return Result<CommerceRelease>.Fail(DeskErrors.Conflict("That public brand slug is already in use."));
        }
        var entry = new
        {
            releaseId = release.Id,
            organizationId,
            brandId,
            revision,
            sourceRevision,
            snapshot = JsonSerializer.Serialize(snapshot, Json),
            note = release.Note,
            actor = draft.Actor,
            publishedAt = release.PublishedAt,
        };
        await connection.ExecuteAsync(Command(releaseSql, entry, transaction, token));
        return Result<CommerceRelease>.Ok(release);
    }

    /// <summary>Finds the brand in the organization, locking it when asked; an error when it is unavailable.</summary>
    private static async Task<AppError?> BrandMissingAsync(
        DbConnection connection,
        DbTransaction? transaction,
        Guid organizationId,
        Guid brandId,
        bool locked,
        CancellationToken token)
    {
        var sql = "SELECT id FROM preparation.brands WHERE organization_id=@organizationId AND id=@brandId"
            + (locked ? " FOR UPDATE" : "");
        Guid? brand = await connection.ExecuteScalarAsync<Guid?>(
            Command(sql, new { organizationId, brandId }, transaction, token));
        return brand is null ? DeskErrors.NotFound("Brand unavailable.") : null;
    }

    /// <summary>Reads the brand's current draft; none before its first save.</summary>
    private static async Task<CommerceDraft?> ReadAsync(
        DbConnection connection,
        DbTransaction? transaction,
        Guid organizationId,
        Guid brandId,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT p.current_revision,r.snapshot::text,p.updated_at
            FROM commerce.profiles p
            JOIN commerce.revisions r
                ON r.organization_id=p.organization_id AND r.brand_id=p.brand_id AND r.revision=p.current_revision
            WHERE p.organization_id=@organizationId AND p.brand_id=@brandId
            """;
        DraftRow? row = await connection.QueryFirstOrDefaultAsync<DraftRow>(
            Command(sql, new { organizationId, brandId }, transaction, token));
        if (row is null) return null;
        var snapshot = JsonSerializer.Deserialize<CommerceSnapshot>(row.Snapshot, Json)!;
        return new CommerceDraft(brandId, row.CurrentRevision, snapshot, row.UpdatedAt);
    }

    /// <summary>Reads who saved the draft after a revision, the last to save first.</summary>
    private static async Task<IReadOnlyList<RevisionAuthor>> SavedSinceAsync(
        DbConnection connection,
        DbTransaction transaction,
        Guid organizationId,
        Guid brandId,
        int revision,
        CancellationToken token)
    {
        const string sql =
            """
            SELECT r.actor AS person_id,u."DisplayName" AS person,count(*)::int AS revisions,
                max(r.revision) AS last_revision,max(r.created_at) AS last_saved_at_utc
            FROM commerce.revisions r
            LEFT JOIN access.users u ON u.id=r.actor
            WHERE r.organization_id=@organizationId AND r.brand_id=@brandId AND r.revision>@revision
            GROUP BY r.actor,u."DisplayName"
            ORDER BY max(r.revision) DESC
            """;
        IEnumerable<RevisionAuthor> authors = await connection.QueryAsync<RevisionAuthor>(
            Command(sql, new { organizationId, brandId, revision }, transaction, token));
        return authors.AsList();
    }

    /// <summary>Refuses a publish that takes something off the public site, naming it and the way on.</summary>
    private static AppError WouldRemove(PublicationRemovals removals)
    {
        var named = string.Join(", ", removals.Names.Take(MaximumNamedRemovals));
        if (removals.Names.Count > MaximumNamedRemovals)
            named += $" and {removals.Names.Count - MaximumNamedRemovals} more";
        var advice = removals.ApprovableEditionIds.Count > 0
            ? "To keep a catalogue that was prepared again, approve its edition in the same publish (editionIds); "
                + "to let the rest go, publish with allowRemovals."
            : "Restore it in the draft first, or publish with allowRemovals to let it go.";
        return DeskErrors.ReasonedConflict(
            $"Publishing would remove {named} from the public site. {advice}",
            ProblemReasonConstants.PublicationWouldRemove,
            new Dictionary<string, object?>
            {
                ["removed"] = removals.Names,
                ["approvableEditionIds"] = removals.ApprovableEditionIds,
            });
    }

    /// <summary>Tells whether a publish or withdrawal reason can be recorded.</summary>
    private static bool Reason(string? text) =>
        !string.IsNullOrWhiteSpace(text) && text.Length <= 1000 && !text.Contains('\0');

    private static IEnumerable<string> EditionHashes(CatalogueEdition edition)
    {
        IEnumerable<string> pdf = edition.PdfSha256 is { } hash ? [hash] : [];
        return pdf.Concat(edition.Pages.SelectMany(page => new[] { page.PngSha256, page.PdfSha256 }));
    }

    private static Result<T> Invalid<T>(string message)
        where T : notnull
    {
        return Result<T>.Fail(DeskErrors.Invalid(message));
    }

    private static CommandDefinition Command(
        string sql,
        object parameters,
        DbTransaction? transaction,
        CancellationToken token)
    {
        return new CommandDefinition(sql, parameters, transaction, cancellationToken: token);
    }

    /// <summary>The brand, actor and expected revision a draft or release write runs against.</summary>
    private sealed record DraftWrite(
        Guid OrganizationId,
        string Actor,
        Guid BrandId,
        int ExpectedRevision,
        CommerceSnapshot? Snapshot);

    /// <summary>A brand's current draft revision, as its columns read.</summary>
    private sealed class DraftRow
    {
        public int CurrentRevision { get; init; }
        public string Snapshot { get; init; } = string.Empty;
        public DateTimeOffset UpdatedAt { get; init; }
    }

    /// <summary>The release that already holds a draft revision.</summary>
    private sealed class HeldRevisionRow
    {
        public int Revision { get; init; }
        public bool IsLive { get; init; }
    }

    /// <summary>One stored release, as its columns read.</summary>
    private sealed class ReleaseRow
    {
        public Guid Id { get; init; }
        public Guid BrandId { get; init; }
        public int Revision { get; init; }
        public int SourceRevision { get; init; }
        public DateTimeOffset PublishedAt { get; init; }
        public string Note { get; init; } = string.Empty;
        public string Snapshot { get; init; } = string.Empty;
        public DateTimeOffset? WithdrawnAt { get; init; }
        public DateTimeOffset? ActivatedAt { get; init; }
        public string? ActivatedBy { get; init; }
        public bool IsLive { get; init; }

        public CommerceReleaseSummary ToSummary()
        {
            return new CommerceReleaseSummary(
                Id,
                BrandId,
                Revision,
                SourceRevision,
                PublishedAt,
                Note,
                WithdrawnAt,
                ActivatedAt,
                ActivatedBy,
                IsLive);
        }

        public CommerceRelease ToRelease()
        {
            return ToRelease(JsonSerializer.Deserialize<CommerceSnapshot>(Snapshot, Json)!);
        }

        public CommerceRelease ToRelease(CommerceSnapshot snapshot)
        {
            return new CommerceRelease(
                Id,
                BrandId,
                Revision,
                SourceRevision,
                PublishedAt,
                Note,
                snapshot,
                WithdrawnAt,
                IsLive);
        }
    }

    /// <summary>One brand media row: its bytes, or the WoD Files file holding them.</summary>
    private sealed class BlobRow
    {
        public string ContentType { get; init; } = string.Empty;
        public byte[]? Bytes { get; init; }
        public string? FileId { get; init; }
    }

    /// <summary>One stored creative import.</summary>
    private sealed class CreativeImportRow
    {
        public Guid Id { get; init; }
        public DateTimeOffset CreatedAt { get; init; }
        public string Snapshot { get; init; } = string.Empty;
    }
}
