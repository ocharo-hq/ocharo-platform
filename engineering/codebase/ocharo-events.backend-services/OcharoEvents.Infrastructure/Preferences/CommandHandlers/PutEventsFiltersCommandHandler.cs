using OcharoEvents.Application.Preferences.Commands;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Infrastructure.Mediation;
using OcharoEvents.Infrastructure.Preferences.Services;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Preferences.CommandHandlers;

/// <summary>Handles <see cref="PutEventsFiltersCommand"/>.</summary>
public sealed class PutEventsFiltersCommandHandler(UserEventsFiltersService filters)
    : ICommandHandler<PutEventsFiltersCommand, AppResult<SavedEventsFiltersModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<SavedEventsFiltersModel>> HandleAsync(
        PutEventsFiltersCommand request, CancellationToken ct)
    {
        return (await filters.SaveAsync(request.Access, request.Body, ct)).ToAppResult();
    }
}
