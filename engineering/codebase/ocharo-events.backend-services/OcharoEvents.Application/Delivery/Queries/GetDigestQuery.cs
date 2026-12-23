using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Queries;

/// <summary>Requests get digest for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Id">The digest.</param>
public sealed record GetDigestQuery(string Catalog, Guid Id)
    : IQuery<AppResult<DigestModel>>;
