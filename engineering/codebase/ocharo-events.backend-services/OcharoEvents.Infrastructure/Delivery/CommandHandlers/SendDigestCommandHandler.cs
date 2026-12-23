using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.CommandHandlers;

/// <summary>Handles <see cref="SendDigestCommand"/>.</summary>
public sealed class SendDigestCommandHandler(EventDigestsService digests)
    : ICommandHandler<SendDigestCommand, AppResult<DigestRunModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestRunModel>> HandleAsync(SendDigestCommand request, CancellationToken ct)
    {
        return (await digests.SendNowAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }
}
