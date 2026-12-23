using OcharoTrends.Domain.Trends.Models;
using OcharoTrends.Application.Trends.Repositories;
using OcharoTrends.Application.Trends.Commands;
using OcharoTrends.Application.Trends.Errors;
using OcharoTrends.Infrastructure.Trends.Services;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Validation;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.Trends.CommandHandlers;

/// <summary>Handles <see cref="PutVideoReviewCommand"/>.</summary>
internal sealed class PutVideoReviewCommandHandler(
    TrendLibrary library,
    IValidator<Review> validator,
    IReviewRepository? store = null)
    : ICommandHandler<PutVideoReviewCommand, AppResult<Video>>
{
    public async ValueTask<AppResult<Video>> HandleAsync(PutVideoReviewCommand command, CancellationToken ct)
    {
        if (library.FindVideo(command.VideoId) is not { } video)
        {
            return AppResult<Video>.Fail(AppErrorFactory.NotFound());
        }

        validator.ValidateAndThrow(command.Review);

        var reviews = store ?? throw AppErrorFactory.ExternalUnavailable("Trends review storage is unavailable.").ToException();
        var saved = await reviews.SaveAsync(
            command.OrganizationId,
            video.Id,
            command.Review,
            command.Reviewer,
            command.UpdatedAt,
            ct);
        if (saved is not null)
        {
            return AppResult<Video>.Ok(video.Apply(saved));
        }

        var current = await reviews.FindAsync(command.OrganizationId, video.Id, ct);
        return AppResult<Video>.Fail(TrendsErrors.ReviewConflict(current is null ? video : video.Apply(current)));
    }
}
