using OcharoTrends.Domain.Trends.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.Trends.Commands;

public sealed record PutVideoReviewCommand(
    Guid OrganizationId,
    string VideoId,
    string Subject,
    Review Review) : ICommand<AppResult<Video>>;
