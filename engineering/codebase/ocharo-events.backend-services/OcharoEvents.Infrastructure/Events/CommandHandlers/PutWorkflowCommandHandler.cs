using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.CommandHandlers;

/// <summary>Handles <see cref="PutWorkflowCommand"/>.</summary>
public sealed class PutWorkflowCommandHandler(EventsApiService events)
    : ICommandHandler<PutWorkflowCommand, AppResult<WorkflowModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<WorkflowModel>> HandleAsync(PutWorkflowCommand request, CancellationToken ct)
    {
        return (await events.PutWorkflowAsync(request.Spec, ct)).ToAppResult();
    }
}
