using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries update digest for the current organization.</summary>
public sealed record UpdateDigestCommand(string Catalog, Guid Id, DigestSpec Spec)
    : ICommand<AppResult<DigestModel>>;
