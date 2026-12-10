using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoTrends.Application.Trends.Queries;

/// <summary>Resolves a storyboard image that a published guide lists, by guide slug and file name.</summary>
public sealed record GetStoryboardImageQuery(string Guide, string File) : IQuery<AppResult<StoryboardImage>>;

public sealed record StoryboardImage(string Path, string ContentType);
