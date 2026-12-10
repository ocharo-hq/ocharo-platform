using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Queries;

/// <summary>Requests list digests for the current organization.</summary>
public sealed record ListDigestsQuery(string Catalog)
    : IQuery<AppResult<IReadOnlyList<DigestModel>>>;
