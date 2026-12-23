using OcharoEvents.Application.Delivery.Queries;
using OcharoEvents.Infrastructure.Delivery.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Digests;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Delivery.QueryHandlers;

/// <summary>Handles <see cref="ListDigestRunsQuery"/>.</summary>
public sealed class ListDigestRunsQueryHandler(EventDigestsService digests)
    : IQueryHandler<ListDigestRunsQuery, AppResult<DigestRunPage>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<DigestRunPage>> HandleAsync(ListDigestRunsQuery request, CancellationToken ct)
    {
        var query = request.Limit is { } size
            ? new DigestRunQuery { Cursor = request.Cursor, Limit = size }
            : new DigestRunQuery { Cursor = request.Cursor };

        return (await digests.ListRunsAsync(request.Catalog, request.Id, query, ct)).ToAppResult();
    }
}
