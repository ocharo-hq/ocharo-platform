using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Queries;

/// <summary>Requests list digest runs for the current organization.</summary>
public sealed record ListDigestRunsQuery(string Catalog, Guid Id, string? Cursor, int? Limit)
    : IQuery<AppResult<DigestRunPage>>;
