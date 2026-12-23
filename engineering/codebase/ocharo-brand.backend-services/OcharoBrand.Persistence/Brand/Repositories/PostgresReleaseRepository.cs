using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Persistence.Brand.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the published releases in PostgreSQL.</summary>
public sealed class PostgresReleaseRepository(OcharoBrandDbContext db) : IReleaseRepository
{
    /// <inheritdoc />
    public Task<ReleaseEntity?> GetLatestAsync(CancellationToken ct)
    {
        return db.Releases.AsNoTracking().OrderByDescending(release => release.Version).FirstOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public Task<int?> GetLatestVersionAsync(CancellationToken ct)
    {
        return db.Releases.MaxAsync(release => (int?)release.Version, ct);
    }

    /// <inheritdoc />
    public Task<ReleaseEntity?> GetByVersionAsync(int version, CancellationToken ct)
    {
        return db.Releases.AsNoTracking().FirstOrDefaultAsync(release => release.Version == version, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<ReleaseEntity>> GetPageAsync(int? before, int size, CancellationToken ct)
    {
        return await db.Releases.AsNoTracking()
            .Where(release => before == null || release.Version < before)
            .OrderByDescending(release => release.Version)
            .Take(size)
            .ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<Result<ReleaseEntity>> CreateAsync(ReleaseEntity release, IReadOnlyCollection<string> imageShas, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        db.Releases.Add(release);
        try
        {
            await db.SaveChangesAsync(ct);
            await db.MediaBlobs
                .Where(image => imageShas.Contains(image.Sha256) && image.DisclosedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(image => image.DisclosedAt, release.PublishedAt), ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException failure) when (failure.GetSqlState() == PostgresErrorCodes.UniqueViolation)
        {
            db.ChangeTracker.Clear();
            return Result<ReleaseEntity>.Fail(BrandErrors.Conflict("Another release was just published. Reload."));
        }

        db.ChangeTracker.Clear();
        return Result<ReleaseEntity>.Ok(release);
    }
}
