using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Queries;

/// <summary>Requests list digest runs for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Id">The digest.</param>
/// <param name="Cursor">The page's cursor.</param>
/// <param name="Limit">The page's size; Events' default when absent.</param>
public sealed record ListDigestRunsQuery(string Catalog, Guid Id, string? Cursor, int? Limit)
    : IQuery<AppResult<DigestRunPage>>;
