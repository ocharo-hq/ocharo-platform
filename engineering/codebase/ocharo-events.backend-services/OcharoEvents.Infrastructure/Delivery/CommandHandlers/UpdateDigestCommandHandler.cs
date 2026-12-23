using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.CommandHandlers;

/// <summary>Handles <see cref="UpdateDigestCommand"/>.</summary>
public sealed class UpdateDigestCommandHandler(EventDigestsService digests)
    : ICommandHandler<UpdateDigestCommand, AppResult<DigestModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestModel>> HandleAsync(UpdateDigestCommand request, CancellationToken ct)
    {
        return (await digests.UpdateAsync(request.Catalog, request.Id, request.Spec, ct)).ToAppResult();
    }
}
