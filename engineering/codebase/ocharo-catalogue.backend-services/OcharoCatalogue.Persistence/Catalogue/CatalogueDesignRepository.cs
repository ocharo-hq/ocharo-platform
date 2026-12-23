using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Core.Services;
using OcharoCatalogue.Application.Catalogue.Designs.Models;
using OcharoCatalogue.Application.Catalogue.Publishing.Hashers;
using OcharoCatalogue.Application.Catalogue.Publishing.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore.Uniqueness.Extensions;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Stores catalogue designs, releases and publications; a failed revision check is a conflict.</summary>
/// <remarks>Every write names the caller, so no path into one can leave its person out.</remarks>
public sealed class CatalogueDesignRepository(OcharoCatalogueDbContext db, ICatalogueCaller caller) : IDesignRepository
{
    private const string SlugIndex = "ux_catalogue_designs_slug_locale";
    private const string SlugTaken = "This catalogue slug is already used in this language.";

    /// <inheritdoc />
    public async Task<IReadOnlyList<CatalogueDesignSummary>> SummariesAsync(bool archived, CancellationToken ct)
    {
        // OFFSET 0 keeps the document parsed once per row; without it every field below parses it again.
        var cards = await db.Database.SqlQuery<DesignCardRow>(
            $"""
             SELECT design.id AS "Id",
                    design.title AS "Title",
                    design.revision AS "Revision",
                    design.archived AS "Archived",
                    design.created_at AS "CreatedAtUtc",
                    design.updated_at AS "UpdatedAtUtc",
                    design.locale AS "Locale",
                    design.slug AS "Slug",
                    snapshot.body IS NOT NULL AS "IsRead",
                    COALESCE(snapshot.body -> 'catalogue' ->> 'description', '') AS "Description",
                    COALESCE((snapshot.body -> 'catalogue' ->> 'isActive')::boolean, false) AS "IsActive",
                    COALESCE((snapshot.body -> 'catalogue' -> 'outputs' ->> 'web')::boolean, false) AS "HasWeb",
                    COALESCE((snapshot.body -> 'catalogue' -> 'outputs' ->> 'pdf')::boolean, false) AS "HasPdf",
                    COALESCE(snapshot.body -> 'catalogue' -> 'web' ->> 'theme', '') AS "Theme",
                    COALESCE(jsonb_array_length(jsonb_path_query_array(
                        snapshot.body,
                        '$.catalogue.web.pages[*] ? (@.isActive == true)')), 0) AS "WebPageCount",
                    COALESCE(jsonb_array_length(jsonb_path_query_array(
                        snapshot.body,
                        '$.pages[*] ? (!exists(@.isActive) || @.isActive == true)')), 0) AS "PdfPageCount"
             FROM catalogue.catalogue_designs AS design
             CROSS JOIN LATERAL (
                 SELECT CASE WHEN pg_input_is_valid(design.document, 'jsonb') THEN design.document::jsonb END AS body
                 OFFSET 0
             ) AS snapshot
             WHERE {archived} OR NOT design.archived
             ORDER BY design.updated_at DESC
             """)
            .ToArrayAsync(ct);
        var unread = cards.Where(card => !card.IsRead).Select(card => card.Id).ToArray();
        if (unread.Length == 0)
        {
            return cards.Select(ToSummary).ToArray();
        }

        // jsonb refuses a number PostgreSQL cannot hold, such as 1e-20000; those documents are read here instead.
        var documents = await db.CatalogueDesigns.AsNoTracking()
            .Where(design => unread.Contains(design.Id))
            .ToDictionaryAsync(design => design.Id, design => design.Json, ct);
        return cards
            .Select(card => documents.TryGetValue(card.Id, out var document) ? card.ReadFrom(document) : card)
            .Select(ToSummary)
            .ToArray();
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<CatalogueDesignRecord>> ListAsync(bool archived, CancellationToken ct)
    {
        return await db.CatalogueDesigns.AsNoTracking()
            .Where(design => archived || !design.Archived)
            .OrderByDescending(design => design.UpdatedAtUtc)
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<CatalogueDesignRecord?> GetAsync(Guid id, CancellationToken ct)
    {
        return db.CatalogueDesigns.AsNoTracking().FirstOrDefaultAsync(design => design.Id == id, ct);
    }

    /// <inheritdoc />
    public async Task<CatalogueDesignRecord> SaveAsync(
        CatalogueDesignRecord record,
        int? expectedRevision,
        CancellationToken ct)
    {
        if (!CatalogueSlug.IsValid(record.Slug) || record.Slug.Length > CatalogueBounds.MaximumDesignSlugLength)
        {
            throw CatalogueErrors.Invalid("Choose an available lowercase catalogue slug.").ToException();
        }

        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        // Called by class: the SDK also brings the Cosmos provider, whose FromSqlRaw makes the call ambiguous.
        var locked = await RelationalQueryableExtensions
            .FromSqlRaw(
                db.CatalogueDesigns,
                $"SELECT * FROM {CatalogueDatabaseConstants.Schema}.catalogue_designs WHERE id = {{0}} FOR UPDATE",
                record.Id)
            .ToListAsync(ct);
        var current = locked.SingleOrDefault();
        if (expectedRevision is { } expected)
        {
            Check(current, expected);
        }

        var slugTaken = await db.CatalogueDesigns.AnyAsync(
            design => design.Id != record.Id
                && !design.Archived
                && design.Slug == record.Slug
                && design.Locale == record.Locale,
            ct);
        if (slugTaken)
        {
            throw Conflict(SlugTaken, CatalogueProblemReasons.SlugTaken);
        }

        CatalogueDesignRecord written;
        if (expectedRevision is null)
        {
            if (current is not null)
            {
                throw Conflict("The design already exists.", CatalogueProblemReasons.AlreadyExists);
            }

            record.Revision = 1;
            db.CatalogueDesigns.Add(record);
            written = record;
        }
        else
        {
            record.CreatedAtUtc = current!.CreatedAtUtc;
            record.Revision = current.Revision + 1;
            db.Entry(current).CurrentValues.SetValues(record);
            written = current;
        }

        // The index decides between two saves that both found the slug free.
        if (!await db.TrySaveChangesUniqueAsync(written, SlugIndex, ct))
        {
            throw Conflict(SlugTaken, CatalogueProblemReasons.SlugTaken);
        }

        db.CatalogueDesignRevisions.Add(ToRevision(record));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return record;
    }

    /// <inheritdoc />
    public async Task ArchiveAsync(
        Guid id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var current = await db.CatalogueDesigns.FirstOrDefaultAsync(design => design.Id == id, ct);
        Check(current, expectedRevision);
        current!.Archived = true;
        current.Revision++;
        current.UpdatedAtUtc = now;
        db.CatalogueDesignRevisions.Add(ToRevision(current));
        await db.CataloguePublications.Where(publication => publication.DesignId == id).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public async Task<CatalogueDesignRecord> RestoreAsync(
        Guid id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var current = await db.CatalogueDesigns.FirstOrDefaultAsync(design => design.Id == id, ct)
            ?? throw CatalogueErrors.NotFound("Catalogue design").ToException();
        if (!current.Archived)
        {
            throw Conflict("This catalogue is not archived.", CatalogueProblemReasons.NotArchived);
        }

        CheckRevision(current, expectedRevision);
        var slugTaken = await db.CatalogueDesigns.AnyAsync(
            design => design.Id != id
                && !design.Archived
                && design.Slug == current.Slug
                && design.Locale == current.Locale,
            ct);
        if (slugTaken)
        {
            throw Conflict(SlugTaken, CatalogueProblemReasons.SlugTaken);
        }

        current.Archived = false;
        current.Revision++;
        current.UpdatedAtUtc = now;

        // The index decides between a restore and a save that both found the slug free.
        if (!await db.TrySaveChangesUniqueAsync(current, SlugIndex, ct))
        {
            throw Conflict(SlugTaken, CatalogueProblemReasons.SlugTaken);
        }

        db.CatalogueDesignRevisions.Add(ToRevision(current));
        await db.SaveChangesAsync(ct);
        await WithdrawReleasesAsync(
            id,
            now,
            ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return current;
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<DesignRevisionSummary>> RevisionsAsync(Guid id, CancellationToken ct)
    {
        return await db.CatalogueDesignRevisions.AsNoTracking()
            .Where(revision => revision.DesignId == id)
            .OrderByDescending(revision => revision.Revision)
            .Select(revision => new DesignRevisionSummary(
                revision.DesignId,
                revision.Revision,
                revision.Title,
                revision.SavedAtUtc,
                CataloguePerson.From(revision.SavedBySubject, revision.SavedByName)))
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<CatalogueDesignRevisionRecord?> RevisionAsync(
        Guid id,
        int revision,
        CancellationToken ct)
    {
        return db.CatalogueDesignRevisions.AsNoTracking()
            .FirstOrDefaultAsync(saved => saved.DesignId == id && saved.Revision == revision, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<StoredRelease>> ReleasesAsync(Guid designId, CancellationToken ct)
    {
        return await db.CatalogueReleases.AsNoTracking()
            .Where(release => release.DesignId == designId)
            .OrderByDescending(release => release.CreatedAtUtc)
            .Select(release => new StoredRelease(
                new CatalogueReleaseRecord
                {
                    Id = release.Id,
                    DesignId = release.DesignId,
                    DesignRevision = release.DesignRevision,
                    Slug = release.Slug,
                    Locale = release.Locale,
                    CreatedAtUtc = release.CreatedAtUtc,
                    PublishedAtUtc = release.PublishedAtUtc,
                    WithdrawnAtUtc = release.WithdrawnAtUtc,
                    Fingerprint = release.Fingerprint,
                    ProductIdsJson = release.ProductIdsJson,
                    ExcludedProductsJson = release.ExcludedProductsJson,
                    PreparedBySubject = release.PreparedBySubject,
                    PreparedByName = release.PreparedByName,
                    PublishedBySubject = release.PublishedBySubject,
                    PublishedByName = release.PublishedByName,
                    FirstPublishedAtUtc = release.FirstPublishedAtUtc,
                    FirstPublishedBySubject = release.FirstPublishedBySubject,
                    FirstPublishedByName = release.FirstPublishedByName,
                    WithdrawnBySubject = release.WithdrawnBySubject,
                    WithdrawnByName = release.WithdrawnByName,
                },
                release.WithdrawnAtUtc == null
                    && db.CataloguePublications.Any(publication => publication.ReleaseId == release.Id)))
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<CatalogueReleaseRecord>> ReleaseRecordsAsync(
        IReadOnlyCollection<Guid> designIds,
        CancellationToken ct)
    {
        return await db.CatalogueReleases.AsNoTracking()
            .Where(release => designIds.Contains(release.DesignId))
            .OrderByDescending(release => release.CreatedAtUtc)
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<CatalogueReleaseRecord?> ReleaseAsync(Guid releaseId, CancellationToken ct)
    {
        return db.CatalogueReleases.AsNoTracking().FirstOrDefaultAsync(release => release.Id == releaseId, ct);
    }

    /// <inheritdoc />
    public async Task PrepareAsync(
        CatalogueReleaseRecord release,
        IReadOnlyList<ReleaseArtifact> artifacts,
        IReadOnlyList<CatalogueReleaseFileRecord> files,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();

        // Publishing repeats both checks serializably; read committed lets two preparations share an artifact.
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var design = await db.CatalogueDesigns.AsNoTracking().FirstOrDefaultAsync(
            row => row.Id == release.DesignId,
            ct);
        Check(design, release.DesignRevision);
        await CheckFingerprintAsync(
            release,
            CatalogueProblemReasons.ProductsChanged,
            ct);

        await AddAssetRangeIfAbsentAsync(artifacts, ct);

        foreach (var file in files.DistinctBy(file => file.Sha256).OrderBy(file => file.Sha256, StringComparer.Ordinal))
        {
            await SaveReleaseFileAsync(file, ct);
        }

        release.PreparedBySubject = caller.Person?.Subject;
        release.PreparedByName = caller.Person?.Name;
        db.CatalogueReleases.Add(release);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public async Task<CatalogueReleaseRecord> PublishAsync(
        Guid designId,
        Guid releaseId,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var design = await db.CatalogueDesigns.AsNoTracking().FirstOrDefaultAsync(row => row.Id == designId, ct);
        Check(design, expectedRevision);
        var release = await db.CatalogueReleases.FirstOrDefaultAsync(
            row => row.Id == releaseId && row.DesignId == designId,
            ct)
            ?? throw CatalogueErrors.NotFound("Prepared release").ToException();
        if (release.WithdrawnAtUtc is not null)
        {
            throw Conflict(
                "This release was withdrawn. Prepare a new release before publishing.",
                CatalogueProblemReasons.ReleaseWithdrawn);
        }

        if (release.DesignRevision != expectedRevision)
        {
            throw Conflict(
                "The saved design changed. Prepare it again before publishing.",
                CatalogueProblemReasons.ReleaseOutdated);
        }

        await CheckFingerprintAsync(
            release,
            CatalogueProblemReasons.ReleaseOutdated,
            ct);
        var key = release.Slug + ":" + release.Locale;
        var current = await db.CataloguePublications.FirstOrDefaultAsync(publication => publication.Key == key, ct);
        if (current is not null && current.DesignId != designId)
        {
            throw await AddressHeldAsync(
                current.DesignId,
                release,
                ct);
        }

        // A slug the design left goes in this language only; its other languages stay public.
        var languageSuffix = ":" + release.Locale;
        await db.CataloguePublications
            .Where(
                publication => publication.DesignId == designId
                    && publication.Key != key
                    && publication.Key.EndsWith(languageSuffix))
            .ExecuteDeleteAsync(ct);
        if (current is null)
        {
            db.CataloguePublications.Add(
                new CataloguePublicationRecord { Key = key, DesignId = designId, ReleaseId = releaseId });
        }
        else
        {
            current.ReleaseId = releaseId;
        }

        // Published again, a release keeps who made it public first beside who put it back.
        if (release is { PublishedAtUtc: not null, FirstPublishedAtUtc: null })
        {
            release.FirstPublishedAtUtc = release.PublishedAtUtc;
            release.FirstPublishedBySubject = release.PublishedBySubject;
            release.FirstPublishedByName = release.PublishedByName;
        }

        release.PublishedAtUtc = now;
        release.PublishedBySubject = caller.Person?.Subject;
        release.PublishedByName = caller.Person?.Name;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return release;
    }

    /// <inheritdoc />
    public async Task WithdrawAsync(
        Guid designId,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var design = await db.CatalogueDesigns.AsNoTracking().FirstOrDefaultAsync(row => row.Id == designId, ct);
        Check(design, expectedRevision);
        await WithdrawReleasesAsync(
            designId,
            now,
            ct);
        await db.CataloguePublications.Where(publication => publication.DesignId == designId).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public async Task<CatalogueReleaseRecord?> PublishedAsync(
        string slug,
        string locale,
        Guid? releaseId,
        CancellationToken ct)
    {
        if (releaseId is not null)
        {
            return await PublicReleases()
                .Where(release => release.Id == releaseId && release.Slug == slug && release.Locale == locale)
                .FirstOrDefaultAsync(ct);
        }

        var current = await db.CataloguePublications.AsNoTracking()
            .FirstOrDefaultAsync(publication => publication.Key == slug + ":" + locale, ct);
        if (current is null)
        {
            return null;
        }

        return await db.CatalogueReleases.AsNoTracking()
            .FirstOrDefaultAsync(
                release => release.Id == current.ReleaseId
                    && release.WithdrawnAtUtc == null
                    && db.CatalogueDesigns.Any(design => design.Id == release.DesignId && !design.Archived),
                ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<PublishedEditionSummary>> EditionsAsync(string locale, CancellationToken ct)
    {
        var current = await CurrentPublications()
            .Select(release => new { release.Id, release.Slug, release.Locale })
            .ToArrayAsync(ct);
        var ids = current.Where(release => release.Locale == locale).Select(release => release.Id).ToArray();
        if (ids.Length == 0)
        {
            return [];
        }

        // A product's text may hold an escaped NUL, which jsonb refuses; the fields read here never do.
        var cards = await db.Database.SqlQuery<EditionCardRow>(
            $"""
             SELECT release.id AS "Id",
                    release.slug AS "Slug",
                    prepared.body ->> 'title' AS "Title",
                    prepared.body ->> 'description' AS "Description",
                    release.locale AS "Locale",
                    release.created_at AS "CreatedAtUtc",
                    COALESCE(jsonb_typeof(prepared.body -> 'web') = 'object', false) AS "HasWeb",
                    prepared.body ->> 'pdfAsset' IS NOT NULL AS "HasPdf"
             FROM catalogue.catalogue_releases AS release
             CROSS JOIN LATERAL (
                 SELECT regexp_replace(release.document, '(?<!\\)((\\\\)*)\\u0000', '\1', 'g')::jsonb AS body
                 OFFSET 0
             ) AS prepared
             WHERE release.id = ANY({ids})
             """)
            .ToArrayAsync(ct);
        var locales = current.ToLookup(release => release.Slug, release => release.Locale, StringComparer.Ordinal);
        return cards.Select(card => ToSummary(card, locales[card.Slug].ToArray())).ToArray();
    }

    /// <inheritdoc />
    public async Task<IReadOnlySet<Guid>> PublishedReleaseIdsAsync(CancellationToken ct)
    {
        return await CurrentPublications().Select(release => release.Id).ToHashSetAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<string>> PublishedLocalesAsync(string slug, CancellationToken ct)
    {
        return await CurrentPublications()
            .Where(release => release.Slug == slug)
            .Select(release => release.Locale)
            .Distinct()
            .ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<CatalogueReleaseRecord>> PublicReleasesByMediaHashAsync(
        string sha256,
        CancellationToken ct)
    {
        if (sha256.ToDocumentPattern() is not { } pattern)
        {
            return [];
        }

        return await PublicReleases().Where(release => EF.Functions.Like(release.Json, pattern)).ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public async Task<ReleaseAssetContent?> OpenAssetAsync(string sha256, CancellationToken ct)
    {
        var asset = await db.CatalogueReleaseAssets.AsNoTracking()
            .Where(asset => asset.Sha256 == sha256)
            .Select(asset => new { asset.ContentType, asset.Bytes.Length })
            .FirstOrDefaultAsync(ct);
        return asset is null
            ? null
            : new ReleaseAssetContent(
                sha256,
                asset.ContentType,
                new ReleaseAssetStream(
                    db,
                    sha256,
                    asset.Length));
    }

    /// <inheritdoc />
    public async Task<IReadOnlySet<string>> HeldAssetsAsync(IReadOnlyCollection<string> hashes, CancellationToken ct)
    {
        return await db.CatalogueReleaseAssets
            .Where(asset => hashes.Contains(asset.Sha256))
            .Select(asset => asset.Sha256)
            .ToHashSetAsync(ct);
    }

    /// <inheritdoc />
    public Task<CatalogueReleaseFileRecord?> ReleaseFileAsync(string sha256, CancellationToken ct)
    {
        return db.CatalogueReleaseFiles.AsNoTracking().FirstOrDefaultAsync(file => file.Sha256 == sha256, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyDictionary<string, string>> AssetsWithoutFileAsync(CancellationToken ct)
    {
        return await db.CatalogueReleaseAssets.AsNoTracking()
            .Where(asset => !db.CatalogueReleaseFiles.Any(file => file.Sha256 == asset.Sha256))
            .Select(asset => new { asset.Sha256, asset.ContentType })
            .ToDictionaryAsync(
                asset => asset.Sha256,
                asset => asset.ContentType,
                StringComparer.Ordinal,
                ct);
    }

    /// <inheritdoc />
    public async Task SaveReleaseFileAsync(CatalogueReleaseFileRecord file, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO catalogue.catalogue_release_files (sha256, content_type, file_id)
             VALUES ({file.Sha256}, {file.ContentType}, {file.FileId})
             ON CONFLICT (sha256) DO UPDATE SET file_id = EXCLUDED.file_id
             """,
            ct);
    }

    private static CatalogueDesignSummary ToSummary(DesignCardRow card)
    {
        var catalogue = new CatalogueDesignSummaryMetadata(
            card.Slug,
            card.Description,
            card.IsActive,
            new CatalogueOutputs(card.HasWeb, card.HasPdf),
            new CatalogueWebSummary(card.Theme, card.WebPageCount),
            card.PdfPageCount);
        return new CatalogueDesignSummary(
            card.Id,
            card.Title,
            card.Revision,
            card.Archived,
            card.CreatedAtUtc,
            card.UpdatedAtUtc,
            card.Locale,
            catalogue);
    }

    private static PublishedEditionSummary ToSummary(EditionCardRow card, IReadOnlyList<string> locales)
    {
        return new PublishedEditionSummary(
            card.Id,
            card.Slug,
            card.Title,
            card.Description,
            card.Locale,
            card.CreatedAtUtc,
            locales,
            card.HasWeb,
            card.HasPdf);
    }

    private static void Check(CatalogueDesignRecord? current, int revision)
    {
        if (current is null)
        {
            throw CatalogueErrors.NotFound("Catalogue design").ToException();
        }

        if (current.Archived)
        {
            throw CatalogueErrors.ArchivedDesign().ToException();
        }

        CheckRevision(current, revision);
    }

    private static void CheckRevision(CatalogueDesignRecord current, int revision)
    {
        if (revision < 1 || revision == int.MaxValue || current.Revision != revision)
        {
            throw CatalogueErrors.StaleDesign().ToException();
        }
    }

    private CatalogueDesignRevisionRecord ToRevision(CatalogueDesignRecord design)
    {
        return new CatalogueDesignRevisionRecord
        {
            Id = Guid.CreateVersion7(),
            DesignId = design.Id,
            Revision = design.Revision,
            Title = design.Title,
            SavedAtUtc = design.UpdatedAtUtc,
            Json = design.Json,
            SavedBySubject = caller.Person?.Subject,
            SavedByName = caller.Person?.Name,
        };
    }

    private static Exception Conflict(string message, string reason)
    {
        return CatalogueErrors.Conflict(message, reason).ToException();
    }

    // A design keeps its other languages on the address it had when they were published, so its title is the clue.
    private async Task<Exception> AddressHeldAsync(
        Guid designId,
        CatalogueReleaseRecord release,
        CancellationToken ct)
    {
        var title = await db.CatalogueDesigns
            .Where(design => design.Id == designId)
            .Select(design => design.Title)
            .FirstAsync(ct);
        return Conflict(
            $"\"{title}\" still publishes the address \"{release.Slug}\" in this language ({release.Locale}). "
            + "Withdraw that catalogue first, or give this one another address.",
            CatalogueProblemReasons.AddressHeld);
    }

    private Task<int> WithdrawReleasesAsync(
        Guid designId,
        DateTimeOffset now,
        CancellationToken ct)
    {
        var subject = caller.Person?.Subject;
        var name = caller.Person?.Name;
        return db.CatalogueReleases
            .Where(
                release => release.DesignId == designId
                    && release.PublishedAtUtc != null
                    && release.WithdrawnAtUtc == null)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(release => release.WithdrawnAtUtc, now)
                    .SetProperty(release => release.WithdrawnBySubject, subject)
                    .SetProperty(release => release.WithdrawnByName, name),
                ct);
    }

    private async Task AddAssetRangeIfAbsentAsync(IReadOnlyList<ReleaseArtifact> artifacts, CancellationToken ct)
    {
        var hashes = artifacts.Select(artifact => artifact.Sha256).ToArray();
        var held = await HeldAssetsAsync(hashes, ct);

        // By hash, so two preparations that share artifacts wait on each other in one order.
        var added = artifacts
            .Where(artifact => !held.Contains(artifact.Sha256))
            .DistinctBy(artifact => artifact.Sha256)
            .OrderBy(artifact => artifact.Sha256, StringComparer.Ordinal);
        foreach (var artifact in added)
        {
            // Npgsql sends a stream as it reads it, so the bytes never stand in memory whole.
            await using var content = artifact.OpenRead();
            var bytes = new NpgsqlParameter { Value = content, NpgsqlDbType = NpgsqlDbType.Bytea };
            await db.Database.ExecuteSqlAsync(
                $"""
                 INSERT INTO catalogue.catalogue_release_assets (sha256, content_type, bytes)
                 VALUES ({artifact.Sha256}, {artifact.ContentType}, {bytes})
                 ON CONFLICT (sha256) DO NOTHING
                 """,
                ct);
        }
    }

    private async Task CheckFingerprintAsync(
        CatalogueReleaseRecord release,
        string reason,
        CancellationToken ct)
    {
        var productIds = CatalogueJson.Read<string[]>(release.ProductIdsJson);
        var products = await db.Products.AsNoTracking()
            .Where(product => productIds.Contains(product.Id))
            .ToArrayAsync(ct);
        var settings = await db.Settings.AsNoTracking().FirstOrDefaultAsync(ct);
        var fingerprint = DesignFingerprint.Create(
            products,
            settings,
            productIds);
        if (fingerprint != release.Fingerprint)
        {
            throw Conflict("Product information changed. Review and prepare the catalogue again.", reason);
        }
    }

    // The releases a current publication points at, whose design is not archived.
    private IQueryable<CatalogueReleaseRecord> CurrentPublications()
    {
        return db.CatalogueReleases.AsNoTracking()
            .Where(release => release.WithdrawnAtUtc == null
                && db.CatalogueDesigns.Any(design => design.Id == release.DesignId && !design.Archived)
                && db.CataloguePublications.Any(publication => publication.ReleaseId == release.Id));
    }

    // Every release anyone may still read: published, not withdrawn, its design not archived.
    private IQueryable<CatalogueReleaseRecord> PublicReleases()
    {
        return db.CatalogueReleases.AsNoTracking()
            .Where(release => release.PublishedAtUtc != null
                && release.WithdrawnAtUtc == null
                && db.CatalogueDesigns.Any(design => design.Id == release.DesignId && !design.Archived));
    }
}
