using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Application.Trends.Queries;
using OcharoTrends.Infrastructure.Trends.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.Trends.QueryHandlers;

internal sealed class ListPublishedGuidesQueryHandler(TrendLibrary library)
    : IQueryHandler<ListPublishedGuidesQuery, AppResult<IReadOnlyList<Guide>>>
{
    public ValueTask<AppResult<IReadOnlyList<Guide>>> HandleAsync(
        ListPublishedGuidesQuery query, CancellationToken cancellationToken)
    {
        return ValueTask.FromResult(AppResult<IReadOnlyList<Guide>>.Ok(library.PublishedGuides));
    }
}
