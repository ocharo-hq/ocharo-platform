using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.QueryHandlers;

/// <summary>Handles <see cref="GetDigestQuery"/>.</summary>
public sealed class GetDigestQueryHandler(EventDigestsService digests)
    : IQueryHandler<GetDigestQuery, AppResult<DigestModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestModel>> HandleAsync(GetDigestQuery request, CancellationToken ct)
    {
        return (await digests.GetAsync(request.Catalog, request.Id, ct)).ToAppResult();
    }
}
