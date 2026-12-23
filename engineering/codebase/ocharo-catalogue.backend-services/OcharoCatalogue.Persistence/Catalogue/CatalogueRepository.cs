using System.Data;
using Microsoft.EntityFrameworkCore;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Core.Repositories;
using OcharoCatalogue.Application.Catalogue.Core.Serializers;
using OcharoCatalogue.Application.Catalogue.Core.Services;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Enums;
using OcharoCatalogue.Application.Catalogue.ProductReleases.Models;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Entities;
using OcharoCatalogue.Domain.Catalogue.Models;
using WoD.Sdk.Beta.Be.Data.EntityFrameworkCore.Uniqueness.Extensions;

namespace OcharoCatalogue.Persistence.Catalogue;

/// <summary>Stores catalogue state in PostgreSQL; a write locks the row it replaces and checks its revision.</summary>
/// <remarks>Every write names the caller, so no path into one can leave its person out.</remarks>
public sealed class CatalogueRepository(OcharoCatalogueDbContext db, ICatalogueCaller caller) : ICatalogueRepository
{
    private const string ProductKeyConstraint = "pk_products";
    private const string CollectionKeyConstraint = "pk_collections";

    /// <inheritdoc />
    public async Task<IReadOnlyList<ProductRecord>> GetProductsAsync(CancellationToken ct)
    {
        return await db.Products.AsNoTracking().ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<ProductRecord>> GetProductsAsync(ProductCriteria criteria, CancellationToken ct)
    {
        // PostgreSQL text holds no NUL, so such a value names no row and must not reach the query.
        if (HasNul(criteria.GarmentType) || HasNul(criteria.Status))
        {
            return [];
        }

        var products = db.Products.AsNoTracking();
        if (criteria.GarmentType is { } garmentType)
        {
            products = products.Where(product => product.GarmentType == garmentType);
        }

        if (criteria.Status is { } status)
        {
            products = products.Where(product => product.Status == status);
        }

        if (criteria.Ids is not null)
        {
            var ids = criteria.Ids.Where(id => !HasNul(id)).ToArray();
            products = products.Where(product => ids.Contains(product.Id));
        }

        return await products.ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlySet<string>> GetProductMediaHashesAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var found = new HashSet<string>(StringComparer.Ordinal);
        var wanted = hashes.ToHashSet(StringComparer.Ordinal);
        if (wanted.Count == 0)
        {
            return found;
        }

        // One document at a time, and no further than the last image takes.
        var documents = db.Products.AsNoTracking().Select(product => product.Json).AsAsyncEnumerable();
        await foreach (var document in documents.WithCancellation(ct))
        {
            var images = CatalogueJson.Read<ProductDocument>(document).Media.Select(image => image.Sha256);
            found.UnionWith(images.Where(wanted.Contains));
            if (found.Count == wanted.Count)
            {
                break;
            }
        }

        return found;
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<string>> GetProductIdsAsync(string? garmentType, CancellationToken ct)
    {
        var products = db.Products.AsNoTracking();
        if (garmentType is not null)
        {
            products = products.Where(product => product.GarmentType == garmentType);
        }

        return await products.Select(product => product.Id).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<string>> GetGarmentTypesInUseAsync(CancellationToken ct)
    {
        return await db.Products.AsNoTracking()
            .Select(product => product.GarmentType)
            .Distinct()
            .OrderBy(garmentType => garmentType)
            .ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<ProductRecord?> FindProductAsync(string id, CancellationToken ct)
    {
        return db.Products.AsNoTracking().FirstOrDefaultAsync(product => product.Id == id, ct);
    }

    /// <inheritdoc />
    public async Task<ProductRecord> InsertProductAsync(
        ProductRecord record,
        string summary,
        CancellationToken ct)
    {
        // A write that failed earlier in this scope leaves nothing behind for this one to save.
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await RequireGarmentTypeAsync(record.GarmentType, ct);
        db.Products.Add(record);
        if (!await db.TrySaveChangesUniqueAsync(record, ProductKeyConstraint, ct))
        {
            throw Conflict(
                $"A product with id '{record.Id}' already exists.",
                CatalogueProblemReasons.AlreadyExists);
        }

        db.ProductRevisions.Add(Snapshot(record, summary));
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return record;
    }

    /// <inheritdoc />
    public async Task<ProductRecord> UpdateProductAsync(
        ProductRecord record,
        int expectedRevision,
        string summary,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var current = (await LockProductsAsync([record.Id], ct)).SingleOrDefault()
            ?? throw CatalogueErrors.NotFound("Product").ToException();
        if (current.Revision != expectedRevision)
        {
            throw CatalogueErrors.StaleProduct(current.Revision).ToException();
        }

        if (current.GarmentType != record.GarmentType)
        {
            await RequireGarmentTypeAsync(record.GarmentType, ct);
        }

        Replace(
            current,
            record,
            summary);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return current;
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<string>> UpdateProductRangeAsync(
        IReadOnlyList<ProductUpdate> updates,
        CancellationToken ct)
    {
        var ids = updates.Select(update => update.Record.Id).ToArray();
        if (ids.Distinct(StringComparer.Ordinal).Count() != ids.Length)
        {
            throw new ArgumentException("A range names each product once.", nameof(updates));
        }

        if (ids.Length == 0)
        {
            return [];
        }

        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var stored = (await LockProductsAsync(ids, ct)).ToDictionary(product => product.Id, StringComparer.Ordinal);
        var conflicting = updates
            .Where(update => !stored.TryGetValue(update.Record.Id, out var current)
                || current.Revision != update.ExpectedRevision)
            .Select(update => update.Record.Id)
            .ToArray();
        if (conflicting.Length > 0)
        {
            db.ChangeTracker.Clear();
            return conflicting;
        }

        foreach (var update in updates)
        {
            var current = stored[update.Record.Id];
            if (current.GarmentType != update.Record.GarmentType)
            {
                await RequireGarmentTypeAsync(update.Record.GarmentType, ct);
            }

            Replace(
                current,
                update.Record,
                update.Summary);
        }

        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return [];
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<RevisionSummary>> GetRevisionsAsync(string productId, CancellationToken ct)
    {
        return await db.ProductRevisions.AsNoTracking()
            .Where(revision => revision.ProductId == productId)
            .OrderByDescending(revision => revision.Revision)
            .Select(revision => new RevisionSummary(
                revision.Revision,
                revision.SavedAt,
                revision.Summary,
                CataloguePerson.From(revision.SavedBySubject, revision.SavedByName)))
            .ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<ProductRevisionRecord?> FindRevisionAsync(
        string productId,
        int revision,
        CancellationToken ct)
    {
        return db.ProductRevisions.AsNoTracking()
            .FirstOrDefaultAsync(saved => saved.ProductId == productId && saved.Revision == revision, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<PersonSave>> GetPersonSavesAsync(CancellationToken ct)
    {
        var products = await db.ProductRevisions
            .Where(revision => revision.SavedBySubject != null || revision.SavedByName != null)
            .GroupBy(revision => revision.ProductId)
            .Select(saves => new PersonSave(
                PersonSaveType.Product,
                saves.Key,
                saves.Max(revision => revision.Revision),
                null))
            .ToListAsync(ct);

        // Rows before deletions, so a collection a person deletes meanwhile is found at least once.
        var collections = await db.Collections
            .Where(row => row.SavedByRevision != null)
            .Select(row => new PersonSave(
                PersonSaveType.Collection,
                row.Id,
                row.SavedByRevision!.Value,
                row.SavedByAtUtc))
            .ToListAsync(ct);
        var deletions = await db.CollectionDeletions
            .Select(deletion => new PersonSave(
                PersonSaveType.CollectionDeletion,
                deletion.CollectionId,
                deletion.Revision,
                deletion.DeletedAtUtc))
            .ToListAsync(ct);
        var settings = await db.Settings
            .Where(row => row.SavedByRevision != null)
            .Select(row => new PersonSave(
                PersonSaveType.Settings,
                row.Id,
                row.SavedByRevision!.Value,
                null))
            .ToListAsync(ct);
        return [.. products, .. collections, .. deletions, .. settings];
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<CollectionRecord>> GetCollectionsAsync(CancellationToken ct)
    {
        return await db.Collections.AsNoTracking().ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<CollectionRecord?> FindCollectionAsync(string id, CancellationToken ct)
    {
        return db.Collections.AsNoTracking().FirstOrDefaultAsync(collection => collection.Id == id, ct);
    }

    /// <inheritdoc />
    public async Task<CollectionRecord> SaveCollectionAsync(
        CollectionRecord record,
        int? expectedRevision,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        if (expectedRevision is null)
        {
            if (!CatalogueSlug.IsValid(record.Id) || record.Id.Length > CatalogueBounds.MaximumIdLength)
            {
                throw CatalogueErrors.Invalid(
                    $"Collection id must be a lowercase slug (max {CatalogueBounds.MaximumIdLength}).").ToException();
            }

            record.Revision = 1;
            Sign(record);
            db.Collections.Add(record);
            if (!await db.TrySaveChangesUniqueAsync(record, CollectionKeyConstraint, ct))
            {
                throw Conflict(
                    $"Collection '{record.Id}' already exists.",
                    CatalogueProblemReasons.AlreadyExists);
            }
        }
        else
        {
            var current = await LockCollectionAsync(record.Id, ct);
            if (current.Revision != expectedRevision)
            {
                throw CatalogueErrors.StaleCollection().ToException();
            }

            current.SortOrder = record.SortOrder;
            current.Revision = expectedRevision.Value + 1;
            current.UpdatedAt = record.UpdatedAt;
            current.Json = record.Json;
            Sign(current);
            record = current;
            await db.SaveChangesAsync(ct);
        }

        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return record;
    }

    /// <inheritdoc />
    public async Task DeleteCollectionAsync(
        string id,
        int expectedRevision,
        DateTimeOffset now,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        var current = await LockCollectionAsync(id, ct);
        if (current.Revision != expectedRevision)
        {
            throw Conflict(
                "The collection was saved elsewhere. Reload before deleting.",
                CatalogueProblemReasons.StaleRevision);
        }

        db.Collections.Remove(current);
        db.CollectionDeletions.Add(new CollectionDeletionRecord
        {
            Id = Guid.CreateVersion7(),
            CollectionId = id,
            Revision = current.Revision,
            SavedAt = current.UpdatedAt,
            Json = current.Json,
            DeletedAtUtc = now,
            DeletedBySubject = caller.Person?.Subject,
            DeletedByName = caller.Person?.Name,
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<CollectionDeletionRecord>> GetCollectionDeletionsAsync(CancellationToken ct)
    {
        return await db.CollectionDeletions.AsNoTracking()
            .OrderByDescending(deletion => deletion.DeletedAtUtc)
            .ThenByDescending(deletion => deletion.Id)
            .ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<MediaBlobRecord?> FindMediaAsync(string sha256, CancellationToken ct)
    {
        return db.MediaBlobs.AsNoTracking().FirstOrDefaultAsync(media => media.Sha256 == sha256, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<MediaBlobRecord>> GetMediaAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var wanted = hashes.Distinct(StringComparer.Ordinal).ToArray();
        return wanted.Length == 0
            ? []
            : await db.MediaBlobs.AsNoTracking().Where(media => wanted.Contains(media.Sha256)).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlySet<string>> GetKnownMediaHashesAsync(
        IReadOnlyCollection<string> hashes,
        CancellationToken ct)
    {
        var wanted = hashes.Distinct(StringComparer.Ordinal).ToArray();
        if (wanted.Length == 0)
        {
            return new HashSet<string>(StringComparer.Ordinal);
        }

        var known = await db.MediaBlobs.AsNoTracking()
            .Where(media => wanted.Contains(media.Sha256))
            .Select(media => media.Sha256)
            .ToListAsync(ct);
        return known.ToHashSet(StringComparer.Ordinal);
    }

    /// <inheritdoc />
    public async Task AddMediaIfAbsentAsync(MediaBlobRecord record, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync(
            $"""
             INSERT INTO catalogue.media_blobs
                 (sha256, content_type, byte_length, file_id, blob_path, preview_path, width, height, stored_at)
             VALUES
                 ({record.Sha256}, {record.ContentType}, {record.ByteLength}, {record.FileId}, {record.BlobPath},
                  {record.PreviewPath}, {record.Width}, {record.Height}, {record.StoredAt.ToUniversalTime()})
             ON CONFLICT (sha256) DO NOTHING
             """,
            ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<MediaBlobRecord>> GetMediaWithoutFileAsync(CancellationToken ct)
    {
        return await db.MediaBlobs.AsNoTracking().Where(media => media.FileId == null).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task SetMediaFileAsync(
        string sha256,
        string fileId,
        CancellationToken ct)
    {
        await db.MediaBlobs
            .Where(media => media.Sha256 == sha256)
            .ExecuteUpdateAsync(set => set.SetProperty(media => media.FileId, fileId), ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public Task<SettingsRecord?> FindSettingsAsync(CancellationToken ct)
    {
        return db.Settings.AsNoTracking().FirstOrDefaultAsync(settings => settings.Id == CatalogueKeys.SettingsId, ct);
    }

    /// <inheritdoc />
    public async Task<SettingsRecord> SaveSettingsAsync(
        SettingsRecord record,
        int? expectedRevision,
        CancellationToken ct)
    {
        db.ChangeTracker.Clear();
        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        // Exclusive against every product write's shared lock, so the types read below stay the types in use.
        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock({CatalogueDatabaseConstants.SettingsLockId})",
            ct);
        var current = await db.Settings.FirstOrDefaultAsync(settings => settings.Id == record.Id, ct);
        if (current?.Revision != expectedRevision)
        {
            throw CatalogueErrors.StaleSettings().ToException();
        }

        var offered = CatalogueJson.Read<CatalogueSettings>(record.Json).GarmentTypes
            .Select(garment => garment.Key)
            .ToHashSet(StringComparer.Ordinal);
        var orphaned = (await GetGarmentTypesInUseAsync(ct)).Where(type => !offered.Contains(type)).ToArray();
        if (orphaned.Length > 0)
        {
            throw CatalogueErrors.Invalid($"Garment types still used by products: {string.Join(", ", orphaned)}.")
                .ToException();
        }

        if (current is null)
        {
            record.Revision = 1;
            db.Settings.Add(record);
        }
        else
        {
            current.Revision += 1;
            current.Json = record.Json;
            record = current;
        }

        record.SavedBySubject = caller.Person?.Subject;
        record.SavedByName = caller.Person?.Name;
        record.SavedByRevision = record.Revision;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        db.ChangeTracker.Clear();
        return record;
    }

    private ProductRevisionRecord Snapshot(ProductRecord record, string summary)
    {
        return new ProductRevisionRecord
        {
            Id = Guid.CreateVersion7(),
            ProductId = record.Id,
            Revision = record.Revision,
            SavedAt = record.UpdatedAt,
            Summary = summary,
            Json = record.Json,
            SavedBySubject = caller.Person?.Subject,

            // Never empty beside no person: only a build that names nobody leaves both empty.
            SavedByName = caller.Person is { } person ? person.Name : CatalogueDatabaseConstants.HostName,
        };
    }

    // An earlier build saves over the row and leaves these behind, so they say what a person last did with it.
    private void Sign(CollectionRecord collection)
    {
        collection.SavedBySubject = caller.Person?.Subject;
        collection.SavedByName = caller.Person?.Name;
        collection.SavedByRevision = collection.Revision;
        collection.SavedByAtUtc = collection.UpdatedAt;
        collection.IsHiddenByPerson = !CatalogueJson.Read<CollectionDocument>(collection.Json).IsPublished;
    }

    private static bool HasNul(string? value)
    {
        return value?.Contains('\0') == true;
    }

    private static Exception Conflict(string message, string reason)
    {
        return CatalogueErrors.Conflict(message, reason).ToException();
    }

    // Ordered by id, so two writes that share rows lock them in one order and cannot deadlock.
    private Task<List<ProductRecord>> LockProductsAsync(string[] ids, CancellationToken ct)
    {
        const string Select = $"SELECT * FROM {CatalogueDatabaseConstants.Schema}.products";

        // Called by class: the SDK also brings the Cosmos provider, whose FromSqlRaw makes the call ambiguous.
        return RelationalQueryableExtensions
            .FromSqlRaw(
                db.Products,
                Select + " WHERE id = ANY({0}) ORDER BY id FOR UPDATE",
                [ids])
            .ToListAsync(ct);
    }

    private async Task<CollectionRecord> LockCollectionAsync(string id, CancellationToken ct)
    {
        const string Select = $"SELECT * FROM {CatalogueDatabaseConstants.Schema}.collections";

        // Called by class: the SDK also brings the Cosmos provider, whose FromSqlRaw makes the call ambiguous.
        var locked = await RelationalQueryableExtensions
            .FromSqlRaw(
                db.Collections,
                Select + " WHERE id = {0} FOR UPDATE",
                id)
            .ToListAsync(ct);
        return locked.SingleOrDefault() ?? throw CatalogueErrors.NotFound("Collection").ToException();
    }

    private void Replace(
        ProductRecord current,
        ProductRecord next,
        string summary)
    {
        current.GarmentType = next.GarmentType;
        current.Status = next.Status;
        current.SortOrder = next.SortOrder;
        current.Revision += 1;
        current.UpdatedAt = next.UpdatedAt;
        current.Json = next.Json;
        db.ProductRevisions.Add(Snapshot(current, summary));
    }

    private async Task RequireGarmentTypeAsync(string garmentType, CancellationToken ct)
    {
        // Shared between product writes; a settings save takes it exclusively, so neither misses the other's change.
        await db.Database.ExecuteSqlAsync(
            $"SELECT pg_advisory_xact_lock_shared({CatalogueDatabaseConstants.SettingsLockId})",
            ct);
        var row = await FindSettingsAsync(ct);
        var settings = row is null ? CatalogueSettings.Default() : CatalogueJson.Read<CatalogueSettings>(row.Json);
        if (settings.GarmentTypes.All(garment => garment.Key != garmentType))
        {
            throw CatalogueErrors.Invalid($"Unknown garment type '{garmentType}'. Add it in settings first.")
                .ToException();
        }
    }
}
