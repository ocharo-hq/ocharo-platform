using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetEventImageQuery"/>.</summary>
public sealed class GetEventImageQueryHandler(EventImagesService images)
    : IQueryHandler<GetEventImageQuery, AppResult<Uri>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<Uri>> HandleAsync(GetEventImageQuery request, CancellationToken ct)
    {
        return (await images.GetImageLinkAsync(
            request.OrganizationId, request.Catalog, request.EventId, request.Index, ct)).ToAppResult();
    }
}
