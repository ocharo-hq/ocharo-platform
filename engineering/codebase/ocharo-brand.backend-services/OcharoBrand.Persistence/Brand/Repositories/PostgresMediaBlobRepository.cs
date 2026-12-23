using Microsoft.EntityFrameworkCore;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the stored images' rows in PostgreSQL.</summary>
public sealed class PostgresMediaBlobRepository(OcharoBrandDbContext db) : IMediaBlobRepository
{
    /// <inheritdoc />
    public Task<MediaBlobEntity?> GetByShaAsync(string sha256, CancellationToken ct)
    {
        return db.MediaBlobs.AsNoTracking().FirstOrDefaultAsync(image => image.Sha256 == sha256, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<MediaBlobEntity>> GetByShasAsync(IReadOnlyCollection<string> shas, CancellationToken ct)
    {
        if (shas.Count == 0) return [];
        return await db.MediaBlobs.AsNoTracking().Where(image => shas.Contains(image.Sha256)).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<MediaBlobEntity>> GetWithoutFileAsync(CancellationToken ct)
    {
        return await db.MediaBlobs.AsNoTracking().Where(image => image.FileId == null).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task AddIfAbsentAsync(MediaBlobEntity image, CancellationToken ct)
    {
        var storedAt = image.StoredAt.ToUniversalTime();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO brand.media_blobs (sha256, content_type, byte_length, file_id, blob_path, preview_path, width, height, stored_at)
            VALUES ({image.Sha256}, {image.ContentType}, {image.ByteLength}, {image.FileId}, {image.BlobPath}, {image.PreviewPath},
                {image.Width}, {image.Height}, {storedAt})
            ON CONFLICT (sha256) DO NOTHING
            """, ct);
    }

    /// <inheritdoc />
    public async Task UpdateFileAsync(string sha256, string fileId, CancellationToken ct)
    {
        await db.MediaBlobs.Where(image => image.Sha256 == sha256)
            .ExecuteUpdateAsync(set => set.SetProperty(image => image.FileId, fileId), ct);
    }

    /// <inheritdoc />
    public async Task DiscloseRangeAsync(IReadOnlyCollection<string> shas, DateTimeOffset at, CancellationToken ct)
    {
        if (shas.Count == 0) return;
        await db.MediaBlobs.Where(image => shas.Contains(image.Sha256) && image.DisclosedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(image => image.DisclosedAt, at), ct);
    }
}
