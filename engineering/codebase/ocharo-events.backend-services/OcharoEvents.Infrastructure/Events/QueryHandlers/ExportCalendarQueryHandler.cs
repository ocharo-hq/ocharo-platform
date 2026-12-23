using OcharoEvents.Application.Events.Queries;
using OcharoEvents.Infrastructure.Events.Services;
using OcharoEvents.Infrastructure.Mediation;
using WoD.Sdk.Beta.Be.Events.Calendar;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;
using WoD.Sdk.Beta.Be.Foundation.Results;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoEvents.Infrastructure.Events.QueryHandlers;

/// <summary>Handles <see cref="ExportCalendarQuery"/>.</summary>
public sealed class ExportCalendarQueryHandler(EventsApiService events)
    : IQueryHandler<ExportCalendarQuery, AppResult<CalendarFile>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<CalendarFile>> HandleAsync(ExportCalendarQuery request, CancellationToken ct)
    {
        if (request.Criteria is Result<EventQuery>.Failure failure)
        {
            return AppResult<CalendarFile>.Fail(failure.Error);
        }

        var criteria = ((Result<EventQuery>.Success)request.Criteria).Value;
        return (await events.ExportCalendarAsync(request.Catalog, criteria, ct)).ToAppResult();
    }
}
