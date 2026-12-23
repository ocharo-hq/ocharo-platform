using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries create digest for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Spec">The digest to store.</param>
public sealed record CreateDigestCommand(string Catalog, DigestSpec Spec)
    : ICommand<AppResult<DigestModel>>;
