using WoW.Two.Sdk.Beta.Be.Events.Workflows;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get workflow for the current organization.</summary>
public sealed record GetWorkflowQuery
    : IQuery<AppResult<WorkflowModel>>;
