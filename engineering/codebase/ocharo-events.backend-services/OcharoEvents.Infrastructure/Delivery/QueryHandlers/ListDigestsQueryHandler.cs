using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.QueryHandlers;

/// <summary>Handles <see cref="ListDigestsQuery"/>.</summary>
public sealed class ListDigestsQueryHandler(EventDigestsService digests)
    : IQueryHandler<ListDigestsQuery, AppResult<IReadOnlyList<DigestModel>>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<IReadOnlyList<DigestModel>>> HandleAsync(
        ListDigestsQuery request, CancellationToken ct)
    {
        return (await digests.ListAsync(request.Catalog, ct)).ToAppResult();
    }
}
