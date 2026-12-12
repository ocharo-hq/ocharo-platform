using OcharoTrends.Domain.Trends.Models;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.Trends.Queries;

public sealed record ListPublishedGuidesQuery : IQuery<AppResult<IReadOnlyList<Guide>>>;
