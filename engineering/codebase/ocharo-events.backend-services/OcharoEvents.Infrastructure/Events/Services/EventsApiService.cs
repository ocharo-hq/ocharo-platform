using OcharoEvents.Application.Events.Commands;
using OcharoEvents.Application.Events.Queries;
using WoD.Sdk.Beta.Be.Events.Calendar;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Events.Intake;
using WoD.Sdk.Beta.Be.Events.Tracking;
using WoD.Sdk.Beta.Be.Events.Workflows;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Events.Services;

/// <summary>Provides the Events page's mirror of WoD Events: each call passed on as sent.</summary>
public sealed class EventsApiService(
    IEventTrackingBroker tracking,
    ICatalogEventsBroker catalogEvents,
    IEventWorkflowsBroker workflows,
    IEventCalendarBroker calendar,
    IEventIntakeBroker intake,
    EventsCallService events)
{
    /// <summary>Lists the catalog's published events with the organization's tracking, as filtered.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="query">The page's filters and cursor.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>One page of the list.</returns>
    public Task<Result<TrackingPage>> ListTrackingAsync(string catalog, TrackingQuery query, CancellationToken token) =>
        events.SendAsync(catalog, nameof(ListTrackingQuery), served => tracking.ListAsync(served, query, token));

    /// <summary>Counts what each filter chip of the tracking list would list, for the list's own query.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="query">The list's query.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The counts per facet.</returns>
    public Task<Result<TrackingFacetsModel>> GetTrackingFacetsAsync(string catalog, TrackingQuery query, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(GetTrackingFacetsQuery), served => tracking.GetFacetsAsync(served, query, token));

    /// <summary>Counts the organization's tracking per stage and lists the nearest open deadlines.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="query">The day and the deadline kinds.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The summary.</returns>
    public Task<Result<TrackingSummaryModel>> GetTrackingSummaryAsync(
        string catalog, TrackingSummaryQuery query, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(GetTrackingSummaryQuery), served => tracking.GetSummaryAsync(served, query, token));

    /// <summary>Gets one event with the organization's tracking.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The tracked event.</returns>
    public Task<Result<TrackedEventModel>> GetTrackingAsync(string catalog, Guid eventId, CancellationToken token) =>
        events.SendAsync(catalog, nameof(GetTrackedEventQuery), served => tracking.GetAsync(served, eventId, token));

    /// <summary>Starts or changes the organization's tracking of an event at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="spec">The tracking to store.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stored tracking.</returns>
    public Task<Result<TrackingModel>> PutTrackingAsync(
        string catalog, Guid eventId, TrackingSpec spec, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(PutTrackingCommand), served => tracking.PutAsync(served, eventId, spec, token));

    /// <summary>Stops tracking an event at the revision the page read.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="expectedRevision">The revision the page read.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The removed tracking.</returns>
    public Task<Result<TrackingModel>> DeleteTrackingAsync(
        string catalog, Guid eventId, int expectedRevision, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(DeleteTrackingCommand), served => tracking.DeleteAsync(
                served, eventId, expectedRevision, token));

    /// <summary>Lists the stage changes of the organization's tracking of an event, oldest first.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="eventId">The event.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stage changes.</returns>
    public Task<Result<IReadOnlyList<TrackingHistoryEntryModel>>> GetTrackingHistoryAsync(
        string catalog, Guid eventId, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(GetTrackingHistoryQuery), served => tracking.GetHistoryAsync(served, eventId, token));

    /// <summary>Gets one event of the catalog.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="id">The event.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The event.</returns>
    public Task<Result<EventModel>> GetEventAsync(string catalog, Guid id, CancellationToken token) =>
        events.SendAsync(catalog, nameof(GetEventQuery), served => catalogEvents.GetAsync(served, id, token));

    /// <summary>Proposes an event, which Events publishes at once in the organization's private catalog.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="spec">The proposed event.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stored event.</returns>
    public Task<Result<EventModel>> ProposeEventAsync(string catalog, EventSpec spec, CancellationToken token) =>
        events.SendAsync(
            catalog, nameof(ProposeEventCommand), served => catalogEvents.ProposeAsync(served, spec, token));

    /// <summary>Gets the organization's workflow: its stages, default stage and custom fields.</summary>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The workflow.</returns>
    public Task<Result<WorkflowModel>> GetWorkflowAsync(CancellationToken token) =>
        events.SendAsync(null, nameof(GetWorkflowQuery), _ => workflows.GetAsync(token));

    /// <summary>Writes the organization's workflow at the revision the page read.</summary>
    /// <param name="spec">The workflow to store.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The stored workflow.</returns>
    public Task<Result<WorkflowModel>> PutWorkflowAsync(WorkflowSpec spec, CancellationToken token) =>
        events.SendAsync(null, nameof(PutWorkflowCommand), _ => workflows.PutAsync(spec, token));

    /// <summary>Exports the catalog's published events the query selects as an iCalendar file.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="query">The events to export.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The calendar file.</returns>
    public Task<Result<CalendarFile>> ExportCalendarAsync(string catalog, EventQuery query, CancellationToken token) =>
        events.SendAsync(catalog, nameof(ExportCalendarQuery), served => calendar.ExportAsync(served, query, token));

    /// <summary>Gets how fresh the catalog's intake is; Events answers its owner organization's members only.</summary>
    /// <param name="catalog">The catalog the route names.</param>
    /// <param name="token">The token that cancels the call.</param>
    /// <returns>The last pull, the newest record and the failing sources.</returns>
    public Task<Result<IntakeFreshnessModel>> GetIntakeFreshnessAsync(string catalog, CancellationToken token) =>
        events.SendAsync(catalog, nameof(GetIntakeFreshnessQuery), served => intake.GetFreshnessAsync(served, token));
}
