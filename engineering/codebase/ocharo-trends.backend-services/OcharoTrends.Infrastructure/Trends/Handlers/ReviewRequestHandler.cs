using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Application.Trends.Repositories;
using OcharoTrends.Infrastructure.Trends.Services;
using OcharoTrends.Application.Trends.Commands;
using OcharoTrends.Application.Trends.Queries;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Foundation.Validation;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.Trends.Handlers;

internal sealed class ReviewRequestHandler(
    TrendLibrary library,
    IValidator<Review> validator,
    IReviewRepository? store = null)
    : IQueryHandler<ListReviewVideosQuery, AppResult<IReadOnlyList<Video>>>,
        ICommandHandler<PutVideoReviewCommand, AppResult<Video>>
{
    public async ValueTask<AppResult<IReadOnlyList<Video>>> HandleAsync(
        ListReviewVideosQuery query, CancellationToken ct)
    {
        var decisions = await Storage.ListAsync(query.OrganizationId, ct);
        var videos = library.Videos
            .Select(video => decisions.TryGetValue(video.Id, out var decision) ? video.Apply(decision) : video)
            .ToArray();

        return AppResult<IReadOnlyList<Video>>.Ok(videos);
    }

    public async ValueTask<AppResult<Video>> HandleAsync(PutVideoReviewCommand command, CancellationToken ct)
    {
        if (library.FindVideo(command.VideoId) is not { } video)
        {
            return AppResult<Video>.Fail(AppErrorFactory.NotFound());
        }

        validator.ValidateAndThrow(command.Review);

        await Storage.SaveAsync(
            command.OrganizationId,
            video.Id,
            command.Review,
            command.Subject,
            ct);

        return AppResult<Video>.Ok(video.Apply(command.Review));
    }

    private IReviewRepository Storage => store ?? throw AppErrorFactory.ExternalUnavailable("Trends review storage is unavailable.").ToException();
}
