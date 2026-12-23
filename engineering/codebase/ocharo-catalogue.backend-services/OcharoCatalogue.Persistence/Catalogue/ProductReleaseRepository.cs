using System.Data;
using Microsoft.EntityFrameworkCore;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Core.Services;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Stores product releases in PostgreSQL, one publish or withdrawal at a time.</summary>
/// <remarks>Each write takes an advisory lock before it reads the newest release, so none acts on an old one.</remarks>
public sealed class ProductReleaseRepository(OcharoCatalogueDbContext db, ICatalogueCaller caller)
    : IProductReleaseRepository
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<ProductReleaseSummary>> GetAllAsync(CancellationToken ct)
    {
        return await Summaries(db.ProductReleases.OrderByDescending(release => release.Revision)).ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<ProductReleaseSummary?> FindAsync(Guid id, CancellationToken ct)
    {
        return Summaries(db.ProductReleases.Where(release => release.Id == id)).FirstOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public Task<ProductReleaseSummary?> FindLatestAsync(CancellationToken ct)
    {
        return Summaries(db.ProductReleases.OrderByDescending(release => release.Revision).Take(1))
            .FirstOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public async Task<ProductReleaseSnapshot?> FindSnapshotAsync(Guid id, CancellationToken ct)
    {
        var document = await db.ProductReleases
            .Where(release => release.Id == id)
            .Select(release => release.Json)
            .FirstOrDefaultAsync(ct);
        return document is null ? null : CatalogueJson.Read<ProductReleaseSnapshot>(document);
    }

    /// <inheritdoc />
    public async Task<ProductReleaseSources> GetSourcesAsync(CancellationToken ct)
    {
        var products = await db.Products.Select(product => new { product.Id, product.Revision }).ToArrayAsync(ct);
        var collections = await db.Collections
            .Select(collection => new { collection.Id, collection.UpdatedAt })
            .ToArrayAsync(ct);
        var settings = await db.Settings
            .Where(settings => settings.Id == CatalogueKeys.SettingsId)
            .Select(settings => settings.Revision)
            .FirstOrDefaultAsync(ct);
        return new ProductReleaseSources(
            products.ToDictionary(
                product => product.Id,
                product => product.Revision,
                StringComparer.Ordinal),
            collections.ToDictionary(
                collection => collection.Id,
                collection => collection.UpdatedAt,
                StringComparer.Ordinal),
            settings);
    }

    /// <inheritdoc />
    /// <remarks>An earlier build names nobody, so what it saved carries no person at its revision.</remarks>
    public async Task<bool> HasLaterSaveOfEarlierBuildAsync(Guid id, CancellationToken ct)
    {
        var document = await db.ProductReleases
            .Where(release => release.Id == id)
            .Select(release => release.SourcesJson)
            .FirstOrDefaultAsync(ct);
        if (document is null)
        {
            return false;
        }

        var sources = CatalogueJson.Read<ProductReleaseSources>(document);
        return await db.Settings.AnyAsync(
                settings => settings.Revision > sources.SettingsRevision
                    && settings.SavedByRevision != settings.Revision,
                ct)
            || await HasUnnamedProductSaveAsync(sources.Products, ct)
            || await HasUnnamedCollectionSaveAsync(sources.Collections, ct);
    }

    /// <inheritdoc />
    public async Task<ProductReleaseSummary> PublishAsync(
        ProductReleaseDraft draft,
        string note,
        Guid? liveReleaseId,
        Guid? sourceReleaseId,
        DateTimeOffset now,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var latest = await LockLatestAsync(ct);
        if ((latest is { IsLive: true } ? latest.Id : (Guid?)null) != liveReleaseId)
        {
            throw CatalogueErrors.StaleChanges().ToException();
        }

        var release = ToRecord(
            draft,
            note,
            latest,
            now);
        release.PublishedBySubject = caller.Person?.Subject;
        release.PublishedByName = caller.Person?.Name;
        release.SourceReleaseId = sourceReleaseId;
        await AddAsync(
            release,
            draft.Snapshot,
            ct);
        await transaction.CommitAsync(ct);
        return (await FindAsync(release.Id, ct))!;
    }

    /// <inheritdoc />
    public async Task<bool> TryAddBySystemAsync(
        ProductReleaseDraft draft,
        string note,
        Guid? latestReleaseId,
        DateTimeOffset now,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var latest = await LockLatestAsync(ct);
        if (latest?.Id != latestReleaseId || latest is { IsLive: false })
        {
            return false;
        }

        var release = ToRecord(
            draft,
            note,
            latest,
            now);
        release.IsMadeBySystem = true;
        await AddAsync(
            release,
            draft.Snapshot,
            ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    /// <inheritdoc />
    public async Task<ProductReleaseSummary> WithdrawAsync(
        Guid id,
        string reason,
        DateTimeOffset now,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockLatestAsync(ct);
        var release = await FindAsync(id, ct) ?? throw CatalogueErrors.NotFound("Product release").ToException();
        if (release.WithdrawnAtUtc is not null)
        {
            throw CatalogueErrors.Conflict(
                $"Release {release.Revision} was withdrawn already.",
                CatalogueProblemReasons.ReleaseWithdrawn).ToException();
        }

        if (!release.IsLive)
        {
            throw CatalogueErrors.Conflict(
                $"Release {release.Revision} is not public any more; a later one replaced it. Withdraw that one.",
                CatalogueProblemReasons.ReleaseNotLive).ToException();
        }

        var subject = caller.Person?.Subject;
        var name = caller.Person?.Name;
        await db.ProductReleases
            .Where(row => row.Id == id)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(row => row.WithdrawnAtUtc, now)
                    .SetProperty(row => row.WithdrawnBySubject, subject)
                    .SetProperty(row => row.WithdrawnByName, name)
                    .SetProperty(row => row.WithdrawalReason, reason),
                ct);
        await transaction.CommitAsync(ct);
        return (await FindAsync(id, ct))!;
    }

    /// <inheritdoc />
    public async Task<int> DeleteSnapshotsAsync(
        int keptCount,
        DateTimeOffset publishedBefore,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        // Numbers have no gap, so counting back from the newest one names the newest releases.
        var ids = await db.ProductReleases
            .Where(release => release.Json != null
                && release.PublishedAtUtc < publishedBefore
                && release.Revision <= db.ProductReleases.Max(other => other.Revision) - keptCount)
            .Select(release => release.Id)
            .ToArrayAsync(ct);
        var deleted = await db.ProductReleases
            .Where(release => ids.Contains(release.Id) && release.Json != null)
            .ExecuteUpdateAsync(
                set => set
                    .SetProperty(release => release.Json, (string?)null)
                    .SetProperty(release => release.SourcesJson, (string?)null),
                ct);
        await db.ProductReleaseImages.Where(image => ids.Contains(image.ReleaseId)).ExecuteDeleteAsync(ct);
        await transaction.CommitAsync(ct);
        return deleted;
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<string>> GetImageHashesAsync(CancellationToken ct)
    {
        return await db.ProductReleaseImages.Select(image => image.Sha256).Distinct().ToArrayAsync(ct);
    }

    /// <inheritdoc />
    public Task<bool> IsShownLiveAsync(string sha256, CancellationToken ct)
    {
        return db.ProductReleaseImages.AnyAsync(
            image => image.Sha256 == sha256
                && db.ProductReleases.Any(release => release.Id == image.ReleaseId
                    && release.WithdrawnAtUtc == null
                    && release.Revision == db.ProductReleases.Max(other => other.Revision)),
            ct);
    }

    private async Task<ProductReleaseSummary?> LockLatestAsync(CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({CatalogueDatabaseConstants.ProductReleaseLockId})",
            ct);
        return await FindLatestAsync(ct);
    }

    private async Task<bool> HasUnnamedProductSaveAsync(
        IReadOnlyDictionary<string, int> released,
        CancellationToken ct)
    {
        var unnamed = await db.ProductRevisions
            .Where(revision => revision.SavedBySubject == null)
            .GroupBy(revision => revision.ProductId)
            .Select(saves => new { ProductId = saves.Key, Revision = saves.Max(revision => revision.Revision) })
            .ToArrayAsync(ct);
        return unnamed.Any(save => save.Revision > released.GetValueOrDefault(save.ProductId));
    }

    private async Task<bool> HasUnnamedCollectionSaveAsync(
        IReadOnlyDictionary<string, DateTimeOffset> released,
        CancellationToken ct)
    {
        var saved = await db.Collections
            .Select(collection => new
            {
                collection.Id,
                collection.UpdatedAt,
                IsNamed = collection.SavedByRevision == collection.Revision,
            })
            .ToDictionaryAsync(collection => collection.Id, StringComparer.Ordinal, ct);
        if (saved.Values.Any(collection => !collection.IsNamed
            && (!released.TryGetValue(collection.Id, out var known) || known != collection.UpdatedAt)))
        {
            return true;
        }

        // An earlier build deletes a collection without a trace; this one keeps it, saved then or later.
        var gone = released.Where(collection => !saved.ContainsKey(collection.Key)).ToArray();
        var ids = gone.Select(collection => collection.Key).ToArray();
        var deletions = (await db.CollectionDeletions
                .Where(deletion => ids.Contains(deletion.CollectionId))
                .Select(deletion => new { deletion.CollectionId, deletion.SavedAt })
                .ToArrayAsync(ct))
            .ToLookup(deletion => deletion.CollectionId, deletion => deletion.SavedAt, StringComparer.Ordinal);
        return gone.Any(collection => !deletions[collection.Key].Any(savedAt => savedAt >= collection.Value));
    }

    private static ProductReleaseRecord ToRecord(
        ProductReleaseDraft draft,
        string note,
        ProductReleaseSummary? latest,
        DateTimeOffset now)
    {
        return new ProductReleaseRecord
        {
            Id = Guid.CreateVersion7(),
            Revision = (latest?.Revision ?? 0) + 1,
            Note = note,
            ProductCount = draft.Snapshot.Products.Count,
            CollectionCount = draft.Snapshot.Collections.Count,
            PublishedAtUtc = now,
            Json = CatalogueJson.Write(draft.Snapshot),
            SourcesJson = CatalogueJson.Write(draft.Sources),
        };
    }

    private async Task AddAsync(
        ProductReleaseRecord release,
        ProductReleaseSnapshot snapshot,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        db.ProductReleases.Add(release);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();

        // From the stored images: one a product names but nobody holds has no bytes to serve or to keep.
        var hashes = snapshot.Products
            .SelectMany(product => product.Images)
            .Select(image => image.Sha256)
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO catalogue.product_release_images (release_id, sha256)
             SELECT {release.Id}, media.sha256 FROM catalogue.media_blobs AS media WHERE media.sha256 = ANY({hashes})
             """,
            ct);
    }

    private IQueryable<ProductReleaseSummary> Summaries(IQueryable<ProductReleaseRecord> releases)
    {
        return releases.AsNoTracking().Select(release => new ProductReleaseSummary(
            release.Id,
            release.Revision,
            release.Note,
            release.ProductCount,
            release.CollectionCount,
            release.PublishedAtUtc,
            CataloguePerson.From(release.PublishedBySubject, release.PublishedByName),
            release.IsMadeBySystem,
            release.SourceReleaseId,
            release.WithdrawnAtUtc,
            CataloguePerson.From(release.WithdrawnBySubject, release.WithdrawnByName),
            release.WithdrawalReason,
            release.WithdrawnAtUtc == null
                && release.Revision == db.ProductReleases.Max(other => other.Revision),
            release.Json != null));
    }
}
