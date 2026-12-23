using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="GetWorkflowQuery"/>.</summary>
public sealed class GetWorkflowQueryHandler(EventsApiService events)
    : IQueryHandler<GetWorkflowQuery, AppResult<WorkflowModel>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<WorkflowModel>> HandleAsync(GetWorkflowQuery request, CancellationToken ct)
    {
        return (await events.GetWorkflowAsync(ct)).ToAppResult();
    }
}
