using OcharoEvents.Application.Events.Queries;
using WoD.Sdk.Beta.Be.Events.CatalogEvents;

namespace OcharoEvents.Api.Events.Models;

/// <summary>Binds a tracking summary's day and deadline kinds.</summary>
public sealed class TrackingSummaryQueryParameters
{
    /// <summary>Gets the day to count from, <c>yyyy-MM-dd</c>; today when absent.</summary>
    public string? Today { get; init; }

    /// <summary>Gets the deadline kinds' wire names.</summary>
    public string[] DeadlineKinds { get; init; } = [];
}

internal static class TrackingSummaryQueryParametersExtensions
{
    internal static GetTrackingSummaryQuery ToQuery(this TrackingSummaryQueryParameters parameters, string catalog)
    {
        var error = EventsQueryValues.TryDay("today", parameters.Today, out var day);
        var kinds = new List<DeadlineKind>();

        if (error is null)
        {
            foreach (var name in parameters.DeadlineKinds)
            {
                error = EventsQueryValues.TryEnum<DeadlineKind>("deadlineKinds", name, out var kind);

                if (error is not null)
                    break;

                if (kind is { } parsed)
                    kinds.Add(parsed);
            }
        }

        return new GetTrackingSummaryQuery
        {
            Catalog = catalog,
            Today = day,
            DeadlineKinds = kinds,
            BindingError = error,
        };
    }
}
