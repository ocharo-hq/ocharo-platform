using OcharoEvents.Application.Delivery.Commands;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.CommandHandlers;

/// <summary>Handles <see cref="DeleteDigestCommand"/>.</summary>
public sealed class DeleteDigestCommandHandler(EventDigestsService digests)
    : ICommandHandler<DeleteDigestCommand, AppResult<DigestModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestModel>> HandleAsync(DeleteDigestCommand request, CancellationToken ct)
    {
        if (request.ExpectedRevision is not { } revision)
        {
            return AppResult<DigestModel>.Fail(OcharoEventsErrors.Invalid("expectedRevision: required."));
        }

        return (await digests.DeleteAsync(request.Catalog, request.Id, revision, ct)).ToAppResult();
    }
}
