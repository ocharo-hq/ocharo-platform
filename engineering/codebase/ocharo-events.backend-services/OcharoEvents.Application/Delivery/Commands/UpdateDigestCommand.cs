using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries update digest for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Id">The digest.</param>
/// <param name="Spec">The replacement.</param>
public sealed record UpdateDigestCommand(string Catalog, Guid Id, DigestSpec Spec)
    : ICommand<AppResult<DigestModel>>;
