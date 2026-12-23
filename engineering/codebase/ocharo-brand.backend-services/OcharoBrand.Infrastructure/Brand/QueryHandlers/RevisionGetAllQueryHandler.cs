using OcharoBrand.Application.Brand.Constants;
using OcharoBrand.Application.Brand.Models;
using OcharoBrand.Application.Brand.Queries;
using OcharoBrand.Application.Brand.Repositories;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoBrand.Infrastructure.Brand.QueryHandlers;

/// <summary>Handles <see cref="RevisionGetAllQuery"/>.</summary>
public sealed class RevisionGetAllQueryHandler(IDraftRepository drafts)
    : IQueryHandler<RevisionGetAllQuery, AppResult<IReadOnlyList<RevisionSummary>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<RevisionSummary>>> HandleAsync(RevisionGetAllQuery request, CancellationToken ct)
    {
        return AppResult<IReadOnlyList<RevisionSummary>>.Ok(await drafts.GetRevisionPageAsync(request.Before, BrandHistoryConstants.PageSize, ct));
    }
}
