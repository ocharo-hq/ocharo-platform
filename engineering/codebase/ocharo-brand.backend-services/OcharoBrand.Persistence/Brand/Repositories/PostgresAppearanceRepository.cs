using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Domain.Brand.Enums;
using OcharoBrand.Persistence.Brand.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the appearances in PostgreSQL.</summary>
/// <remarks>A refused window, or the deadlock two such writes may meet, is one and the same conflict.</remarks>
public sealed class PostgresAppearanceRepository(OcharoBrandDbContext db) : IAppearanceRepository
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<AppearanceEntity>> GetAllAsync(CancellationToken ct)
    {
        return await db.Appearances.AsNoTracking().OrderByDescending(appearance => appearance.StartsAt).ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<AppearanceEntity>> GetUpcomingAsync(DateTimeOffset now, CancellationToken ct)
    {
        return await db.Appearances.AsNoTracking()
            .Where(appearance => appearance.Status == AppearanceStatus.Scheduled && appearance.EndsAt > now)
            .OrderBy(appearance => appearance.StartsAt)
            .ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<AppearanceEntity?> GetByIdAsync(string id, CancellationToken ct)
    {
        return db.Appearances.AsNoTracking().FirstOrDefaultAsync(appearance => appearance.Id == id, ct);
    }

    /// <inheritdoc />
    public Task<AppearanceEntity?> GetOverlappingAsync(string id, DateTimeOffset startsAt, DateTimeOffset endsAt, CancellationToken ct)
    {
        return db.Appearances.AsNoTracking()
            .Where(appearance => appearance.Id != id && appearance.Status == AppearanceStatus.Scheduled
                && appearance.StartsAt < endsAt && appearance.EndsAt > startsAt)
            .OrderByDescending(appearance => appearance.StartsAt)
            .FirstOrDefaultAsync(ct);
    }

    /// <inheritdoc />
    public async Task<Result<AppearanceEntity>> CreateAsync(AppearanceEntity appearance, CancellationToken ct)
    {
        db.Appearances.Add(appearance);
        return await SaveAsync(appearance, ct);
    }

    /// <inheritdoc />
    public async Task<Result<AppearanceEntity>> UpdateAsync(AppearanceEntity appearance, int expectedRevision, CancellationToken ct)
    {
        db.Appearances.Update(appearance).Property(stored => stored.Revision).OriginalValue = expectedRevision;
        try
        {
            return await SaveAsync(appearance, ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            var stored = await GetByIdAsync(appearance.Id, ct);
            return Result<AppearanceEntity>.Fail(stored is null ? BrandErrors.NotFound("Appearance") : BrandErrors.AppearanceStale(stored.Revision));
        }
    }

    private async Task<Result<AppearanceEntity>> SaveAsync(AppearanceEntity appearance, CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (Exception failure) when (failure.GetSqlState() is PostgresErrorCodes.ExclusionViolation or PostgresErrorCodes.DeadlockDetected)
        {
            db.ChangeTracker.Clear();
            return Result<AppearanceEntity>.Fail(BrandErrors.AppearanceOverlap());
        }

        db.ChangeTracker.Clear();
        return Result<AppearanceEntity>.Ok(appearance);
    }
}
