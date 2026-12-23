using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.QueryHandlers;

/// <summary>Handles <see cref="PreviewDigestQuery"/>.</summary>
public sealed class PreviewDigestQueryHandler(EventDigestsService digests)
    : IQueryHandler<PreviewDigestQuery, AppResult<DigestPreviewModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestPreviewModel>> HandleAsync(PreviewDigestQuery request, CancellationToken ct)
    {
        return (await digests.PreviewAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }
}
