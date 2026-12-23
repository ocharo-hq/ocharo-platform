using Microsoft.EntityFrameworkCore;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the apps that read the public kit in PostgreSQL.</summary>
public sealed class PostgresConsumerRepository(OcharoBrandDbContext db) : IConsumerRepository
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<ConsumerEntity>> GetAllAsync(CancellationToken ct)
    {
        return await db.Consumers.AsNoTracking().OrderBy(consumer => consumer.App).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task UpsertAsync(ConsumerEntity consumer, CancellationToken ct)
    {
        // One statement, so two first reads of one app never collide.
        var seenAt = consumer.LastSeenAt.ToUniversalTime();
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO brand.consumers (app, last_seen_at, last_release, last_path)
            VALUES ({consumer.App}, {seenAt}, {consumer.LastRelease}, {consumer.LastPath})
            ON CONFLICT (app) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at, last_release = EXCLUDED.last_release,
                last_path = EXCLUDED.last_path
            """, ct);
    }
}
