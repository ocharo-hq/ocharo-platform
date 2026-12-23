using OcharoTrends.Domain.Trends.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.Trends.Commands;

/// <summary>Represents a command to save a video's review over the version its author read.</summary>
public sealed record PutVideoReviewCommand(
    Guid OrganizationId,
    string VideoId,
    Reviewer Reviewer,
    Review Review,
    DateTimeOffset? UpdatedAt) : ICommand<AppResult<Video>>;
