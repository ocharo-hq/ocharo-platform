using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Commands;

/// <summary>Carries put workflow for the current organization.</summary>
/// <param name="Spec">The workflow to store.</param>
public sealed record PutWorkflowCommand(WorkflowSpec Spec)
    : ICommand<AppResult<WorkflowModel>>;
