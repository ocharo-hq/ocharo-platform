using WoW.Two.Sdk.Beta.Be.Events.Workflows;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries put workflow for the current organization.</summary>
public sealed record PutWorkflowCommand(WorkflowSpec Spec)
    : ICommand<AppResult<WorkflowModel>>;
