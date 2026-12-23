using Microsoft.EntityFrameworkCore;
using Npgsql;
using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Errors;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Repositories;
using OcharoBrand.Domain.Brand;
using OcharoBrand.Domain.Brand.Entities;
using OcharoBrand.Persistence.Brand.Extensions;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Persistence.Brand.Repositories;

/// <summary>Accesses the draft and its revision snapshots in PostgreSQL.</summary>
public sealed class PostgresDraftRepository(OcharoBrandDbContext db) : IDraftRepository
{
    /// <inheritdoc />
    public Task<DraftEntity?> GetAsync(CancellationToken ct)
    {
        return db.Drafts.AsNoTracking().FirstOrDefaultAsync(draft => draft.Id == BrandDraftConstants.DraftId, ct);
    }

    /// <inheritdoc />
    public async Task<IReadOnlyList<RevisionSummary>> GetRevisionPageAsync(int? before, int size, CancellationToken ct)
    {
        var rows = await db.DraftRevisions.AsNoTracking()
            .Where(revision => before == null || revision.Revision < before)
            .OrderByDescending(revision => revision.Revision)
            .Take(size)
            .Select(revision => new { revision.Revision, revision.SavedAt, revision.SavedBySubject, revision.SavedByName, revision.Summary })
            .ToListAsync(ct);

        return rows.Select(row => new RevisionSummary(
            row.Revision, row.SavedAt, row.SavedBySubject is null ? null : new BrandActor(row.SavedBySubject, row.SavedByName), row.Summary)).ToList();
    }

    /// <inheritdoc />
    public async Task<Result<DraftEntity>> SaveAsync(DraftEntity draft, int expectedRevision, string summary, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var current = await db.Drafts.FirstOrDefaultAsync(stored => stored.Id == draft.Id, ct);
        if ((current?.Revision ?? 0) != expectedRevision)
        {
            db.ChangeTracker.Clear();
            return Result<DraftEntity>.Fail(BrandErrors.Conflict($"The brand was saved elsewhere (now revision {current?.Revision ?? 0}). Reload before saving."));
        }

        if (current is null) db.Drafts.Add(draft);
        else db.Entry(current).CurrentValues.SetValues(draft);
        db.DraftRevisions.Add(new DraftRevisionEntity
        {
            Id = Guid.NewGuid(),
            Revision = draft.Revision,
            SavedAt = draft.UpdatedAt,
            SavedBySubject = draft.UpdatedBySubject,
            SavedByName = draft.UpdatedByName,
            Summary = summary,
            Json = draft.Json,
        });
        try
        {
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException failure) when (failure is DbUpdateConcurrencyException || failure.GetSqlState() == PostgresErrorCodes.UniqueViolation)
        {
            // Another save took this revision between the read and the write: its row lock decided the order.
            db.ChangeTracker.Clear();
            return Result<DraftEntity>.Fail(BrandErrors.Conflict("The brand was saved elsewhere. Reload before saving."));
        }

        db.ChangeTracker.Clear();
        return Result<DraftEntity>.Ok(draft);
    }
}
