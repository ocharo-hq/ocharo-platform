using OcharoEvents.Application.Preferences.Commands;
using OcharoEvents.Infrastructure.Preferences.Services;
using WoD.Sdk.Beta.Be.Mediator;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Preferences.CommandHandlers;

/// <summary>Handles <see cref="DeleteEventsFiltersCommand"/>.</summary>
public sealed class DeleteEventsFiltersCommandHandler(UserEventsFiltersService filters)
    : ICommandHandler<DeleteEventsFiltersCommand, AppResult<Unit>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<Unit>> HandleAsync(DeleteEventsFiltersCommand request, CancellationToken ct)
    {
        await filters.DeleteAsync(request.Access, ct);

        return AppResult<Unit>.Ok(Unit.Value);
    }
}
