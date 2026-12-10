using OcharoTrends.Domain.Trends.Models;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.Trends.Queries;

public sealed record ListReviewVideosQuery(Guid OrganizationId) : IQuery<AppResult<IReadOnlyList<Video>>>;
