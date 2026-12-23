using WoD.Sdk.Beta.Be.Events.Calendar;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Application.Events.Queries;

/// <summary>Requests export calendar for the current organization.</summary>
/// <param name="Catalog">The catalog the route names.</param>
/// <param name="Criteria">The filters read from the query, or why they could not be.</param>
public sealed record ExportCalendarQuery(string Catalog, Result<EventQuery> Criteria)
    : IQuery<AppResult<CalendarFile>>;
