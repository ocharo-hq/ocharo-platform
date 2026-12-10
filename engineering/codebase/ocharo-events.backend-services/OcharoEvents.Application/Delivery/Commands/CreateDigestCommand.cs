using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries create digest for the current organization.</summary>
public sealed record CreateDigestCommand(string Catalog, DigestSpec Spec)
    : ICommand<AppResult<DigestModel>>;
