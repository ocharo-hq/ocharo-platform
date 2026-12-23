using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Application.Trends.Repositories;
using OcharoTrends.Application.Trends.Queries;
using OcharoTrends.Infrastructure.Trends.Services;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.Trends.QueryHandlers;

/// <summary>Handles <see cref="ListReviewVideosQuery"/>.</summary>
internal sealed class ListReviewVideosQueryHandler(TrendLibrary library, IReviewRepository? store = null)
    : IQueryHandler<ListReviewVideosQuery, AppResult<IReadOnlyList<Video>>>
{
    public async ValueTask<AppResult<IReadOnlyList<Video>>> HandleAsync(
        ListReviewVideosQuery query, CancellationToken ct)
    {
        var reviews = store ?? throw AppErrorFactory.ExternalUnavailable("Trends review storage is unavailable.").ToException();
        var decisions = await reviews.ListAsync(query.OrganizationId, ct);
        var videos = library.Videos
            .Select(video => decisions.TryGetValue(video.Id, out var decision) ? video.Apply(decision) : video)
            .ToArray();

        return AppResult<IReadOnlyList<Video>>.Ok(videos);
    }
}
