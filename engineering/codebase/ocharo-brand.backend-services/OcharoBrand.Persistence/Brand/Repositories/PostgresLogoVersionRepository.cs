using Microsoft.EntityFrameworkCore;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand.Entities;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the uploaded logo versions in PostgreSQL.</summary>
public sealed class PostgresLogoVersionRepository(OcharoBrandDbContext db) : ILogoVersionRepository
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<LogoVersionEntity>> GetAllAsync(CancellationToken ct)
    {
        return await db.LogoVersions.AsNoTracking().ToListAsync(ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<LogoVersionEntity>> GetByIdsAsync(IReadOnlyCollection<string> ids, CancellationToken ct)
    {
        if (ids.Count == 0) return [];
        return await db.LogoVersions.AsNoTracking().Where(version => ids.Contains(version.Id)).ToListAsync(ct);
    }

    /// <inheritdoc />
    public Task<LogoVersionEntity?> GetByIdAsync(string id, CancellationToken ct)
    {
        return db.LogoVersions.AsNoTracking().FirstOrDefaultAsync(version => version.Id == id, ct);
    }

    /// <inheritdoc />
    public Task<LogoVersionEntity?> GetByFileAsync(string slot, string sha256, CancellationToken ct)
    {
        return db.LogoVersions.AsNoTracking().FirstOrDefaultAsync(version => version.Slot == slot && version.Sha256 == sha256, ct);
    }

    /// <inheritdoc />
    public async Task CreateAsync(LogoVersionEntity version, CancellationToken ct)
    {
        db.LogoVersions.Add(version);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <inheritdoc />
    public async Task UpdateAsync(LogoVersionEntity version, CancellationToken ct)
    {
        db.LogoVersions.Update(version);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
    }
}
