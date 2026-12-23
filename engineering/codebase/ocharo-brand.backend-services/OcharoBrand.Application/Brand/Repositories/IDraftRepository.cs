using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Domain.Brand.Entities;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoBrand.Application.Brand.Repositories;

/// <summary>Defines access to the brand draft and its revision snapshots.</summary>
public interface IDraftRepository
{
    /// <summary>Gets the draft, or none before the seed.</summary>
    Task<DraftEntity?> GetAsync(CancellationToken ct);

    /// <summary>Gets one page of saved revisions, newest first.</summary>
    /// <param name="before">The revision the page ends before; none starts at the newest.</param>
    /// <param name="size">The most rows the page carries.</param>
    /// <param name="ct">Token to cancel the read.</param>
    Task<IReadOnlyList<RevisionSummary>> GetRevisionPageAsync(int? before, int size, CancellationToken ct);

    /// <summary>Saves the draft with its snapshot; a conflict when the stored revision differs.</summary>
    Task<Result<DraftEntity>> SaveAsync(DraftEntity draft, int expectedRevision, string summary, CancellationToken ct);
}
