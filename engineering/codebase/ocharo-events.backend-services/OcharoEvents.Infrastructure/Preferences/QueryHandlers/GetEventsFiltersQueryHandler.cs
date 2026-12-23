using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Queries;
using OcharoEvents.Infrastructure.Preferences.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Preferences.QueryHandlers;

/// <summary>Handles <see cref="GetEventsFiltersQuery"/>.</summary>
public sealed class GetEventsFiltersQueryHandler(UserEventsFiltersService filters)
    : IQueryHandler<GetEventsFiltersQuery, AppResult<EventsFiltersSnapshot>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<EventsFiltersSnapshot>> HandleAsync(
        GetEventsFiltersQuery request, CancellationToken ct)
    {
        var snapshot = new EventsFiltersSnapshot(await filters.GetAsync(request.Access, ct));

        return AppResult<EventsFiltersSnapshot>.Ok(snapshot);
    }
}
