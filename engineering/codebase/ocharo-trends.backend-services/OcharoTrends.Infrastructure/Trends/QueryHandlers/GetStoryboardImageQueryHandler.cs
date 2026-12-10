using OcharoTrends.Application.Trends.Queries;
using OcharoTrends.Infrastructure.Trends.Services;
using WoW.Two.Sdk.Beta.Be.Foundation.Errors;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Infrastructure.Trends.QueryHandlers;

internal sealed class GetStoryboardImageQueryHandler(TrendLibrary library)
    : IQueryHandler<GetStoryboardImageQuery, AppResult<StoryboardImage>>
{
    public ValueTask<AppResult<StoryboardImage>> HandleAsync(
        GetStoryboardImageQuery query, CancellationToken cancellationToken)
    {
        var image = library.FindStoryboardImage(query.Guide, query.File);
        return ValueTask.FromResult(image is null
            ? AppResult<StoryboardImage>.Fail(AppErrorFactory.NotFound())
            : AppResult<StoryboardImage>.Ok(image));
    }
}
