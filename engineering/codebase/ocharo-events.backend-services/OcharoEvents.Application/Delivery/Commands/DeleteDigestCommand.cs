using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries delete digest for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Id">The digest.</param>
/// <param name="ExpectedRevision">The revision the page read; required.</param>
public sealed record DeleteDigestCommand(string Catalog, Guid Id, int? ExpectedRevision)
    : ICommand<AppResult<DigestModel>>;
