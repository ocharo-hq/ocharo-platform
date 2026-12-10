using WoW.Two.Sdk.Beta.Be.Events.Digests;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Delivery.Commands;

/// <summary>Carries delete digest for the current organization.</summary>
public sealed record DeleteDigestCommand(string Catalog, Guid Id, int ExpectedRevision)
    : ICommand<AppResult<DigestModel>>;
