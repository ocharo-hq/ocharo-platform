using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests get workflow for the current organization.</summary>
public sealed record GetWorkflowQuery
    : IQuery<AppResult<WorkflowModel>>;
