using OcharoEvents.Application.Preferences.Commands;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Application.Preferences.Queries;
using OcharoEvents.Infrastructure.Mediation;
using OcharoEvents.Infrastructure.Preferences.Services;
using WoW.Two.Sdk.Beta.Be.Mediator;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Preferences.Handlers;

internal sealed class EventsFiltersRequestHandler(UserEventsFiltersService filters)
    : IQueryHandler<GetEventsFiltersQuery, AppResult<EventsFiltersSnapshot>>,
        ICommandHandler<PutEventsFiltersCommand, AppResult<SavedEventsFiltersModel>>,
        ICommandHandler<DeleteEventsFiltersCommand, AppResult<Unit>>
{
    public async ValueTask<AppResult<EventsFiltersSnapshot>> HandleAsync(GetEventsFiltersQuery query, CancellationToken ct)
    {
        var filtersSnapshot = new EventsFiltersSnapshot(await filters.GetAsync(query.Access, ct));

        return AppResult<EventsFiltersSnapshot>.Ok(filtersSnapshot);
    }

    public async ValueTask<AppResult<SavedEventsFiltersModel>> HandleAsync(PutEventsFiltersCommand command, CancellationToken ct)
    {
        return (await filters.SaveAsync(command.Access, command.Body, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<Unit>> HandleAsync(DeleteEventsFiltersCommand command, CancellationToken ct)
    {
        await filters.DeleteAsync(command.Access, ct);

        return AppResult<Unit>.Ok(Unit.Value);
    }
}
