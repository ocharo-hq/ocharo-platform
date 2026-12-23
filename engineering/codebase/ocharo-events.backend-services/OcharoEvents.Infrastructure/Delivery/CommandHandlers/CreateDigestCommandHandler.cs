using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.CommandHandlers;

/// <summary>Handles <see cref="CreateDigestCommand"/>.</summary>
public sealed class CreateDigestCommandHandler(EventDigestsService digests)
    : ICommandHandler<CreateDigestCommand, AppResult<DigestModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestModel>> HandleAsync(CreateDigestCommand request, CancellationToken ct)
    {
        return (await digests.CreateAsync(request.Catalog, request.Spec, ct)).ToAppResult();
    }
}
