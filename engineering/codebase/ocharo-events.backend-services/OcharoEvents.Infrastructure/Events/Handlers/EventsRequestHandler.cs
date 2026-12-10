using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoW.Two.Sdk.Beta.Be.Events.Calendar;
using WoW.Two.Sdk.Beta.Be.Events.CatalogEvents;
using WoW.Two.Sdk.Beta.Be.Events.Intake;
using WoW.Two.Sdk.Beta.Be.Events.Tracking;
using WoW.Two.Sdk.Beta.Be.Events.Workflows;
using WoW.Two.Sdk.Beta.Be.Foundation.Results;
using WoW.Two.Sdk.Beta.Be.Mediator.Cqrs;
using WoW.Two.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.Handlers;

internal sealed class EventsRequestHandler(EventsApiService events, EventImagesService images, TimeProvider time)
    : IQueryHandler<ListTrackingQuery, AppResult<TrackingPage>>,
        IQueryHandler<GetTrackingFacetsQuery, AppResult<TrackingFacetsModel>>,
        IQueryHandler<GetTrackingSummaryQuery, AppResult<TrackingSummaryModel>>,
        IQueryHandler<GetTrackedEventQuery, AppResult<TrackedEventModel>>,
        IQueryHandler<GetTrackingHistoryQuery, AppResult<IReadOnlyList<TrackingHistoryEntryModel>>>,
        IQueryHandler<GetEventQuery, AppResult<EventModel>>,
        IQueryHandler<GetEventImageQuery, AppResult<Uri>>,
        IQueryHandler<GetWorkflowQuery, AppResult<WorkflowModel>>,
        IQueryHandler<ExportCalendarQuery, AppResult<CalendarFile>>,
        IQueryHandler<GetIntakeFreshnessQuery, AppResult<IntakeFreshnessModel>>,
        ICommandHandler<PutTrackingCommand, AppResult<TrackingModel>>,
        ICommandHandler<DeleteTrackingCommand, AppResult<TrackingModel>>,
        ICommandHandler<ProposeEventCommand, AppResult<EventModel>>,
        ICommandHandler<PutWorkflowCommand, AppResult<WorkflowModel>>
{
    public async ValueTask<AppResult<TrackingPage>> HandleAsync(
        ListTrackingQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<TrackingQuery>.Failure failure)
        {
            return AppResult<TrackingPage>.Fail(failure.Error);
        }

        var criteria = ((Result<TrackingQuery>.Success)request.Criteria).Value;
        return (await events.ListTrackingAsync(request.Catalog, criteria, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<TrackingFacetsModel>> HandleAsync(
        GetTrackingFacetsQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<TrackingQuery>.Failure failure)
        {
            return AppResult<TrackingFacetsModel>.Fail(failure.Error);
        }

        var criteria = ((Result<TrackingQuery>.Success)request.Criteria).Value;
        return (await events.GetTrackingFacetsAsync(request.Catalog, criteria, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<TrackingSummaryModel>> HandleAsync(
        GetTrackingSummaryQuery request, CancellationToken ct)
    {
        if (request.BindingError is { } invalid)
        {
            return AppResult<TrackingSummaryModel>.Fail(invalid);
        }

        var criteria = new TrackingSummaryQuery
        {
            Today = request.Today ?? DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime),
            DeadlineKinds = request.DeadlineKinds,
        };

        return (await events.GetTrackingSummaryAsync(request.Catalog, criteria, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<TrackedEventModel>> HandleAsync(
        GetTrackedEventQuery request, CancellationToken ct)
    {
        return (await events.GetTrackingAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<IReadOnlyList<TrackingHistoryEntryModel>>> HandleAsync(
        GetTrackingHistoryQuery request, CancellationToken ct)
    {
        return (await events.GetTrackingHistoryAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<EventModel>> HandleAsync(
        GetEventQuery request, CancellationToken ct)
    {
        return (await events.GetEventAsync(request.Catalog, request.EventId, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<Uri>> HandleAsync(
        GetEventImageQuery request, CancellationToken ct)
    {
        return (await images.GetImageLinkAsync(request.Catalog, request.EventId, request.Index, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<WorkflowModel>> HandleAsync(
        GetWorkflowQuery request, CancellationToken ct)
    {
        return (await events.GetWorkflowAsync(ct)).ToAppResult();
    }

    public async ValueTask<AppResult<CalendarFile>> HandleAsync(
        ExportCalendarQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<EventQuery>.Failure failure)
        {
            return AppResult<CalendarFile>.Fail(failure.Error);
        }

        var criteria = ((Result<EventQuery>.Success)request.Criteria).Value;
        return (await events.ExportCalendarAsync(request.Catalog, criteria, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<IntakeFreshnessModel>> HandleAsync(
        GetIntakeFreshnessQuery request, CancellationToken ct)
    {
        return (await events.GetIntakeFreshnessAsync(request.Catalog, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<TrackingModel>> HandleAsync(
        PutTrackingCommand request, CancellationToken ct)
    {
        return (await events.PutTrackingAsync(request.Catalog, request.EventId, request.Spec, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<TrackingModel>> HandleAsync(
        DeleteTrackingCommand request, CancellationToken ct)
    {
        if (request.ExpectedRevision is not { } revision)
        {
            return AppResult<TrackingModel>.Fail(OcharoEventsErrors.Invalid("expectedRevision: required."));
        }

        return (await events.DeleteTrackingAsync(request.Catalog, request.EventId, revision, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<EventModel>> HandleAsync(
        ProposeEventCommand request, CancellationToken ct)
    {
        return (await events.ProposeEventAsync(request.Catalog, request.Spec, ct)).ToAppResult();
    }

    public async ValueTask<AppResult<WorkflowModel>> HandleAsync(
        PutWorkflowCommand request, CancellationToken ct)
    {
        return (await events.PutWorkflowAsync(request.Spec, ct)).ToAppResult();
    }
}
