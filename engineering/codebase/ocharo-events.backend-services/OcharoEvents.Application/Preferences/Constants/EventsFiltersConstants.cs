using WoD.Sdk.Beta.Be.Events;

namespace OcharoEvents.Application.Preferences.Constants;

/// <summary>Holds the limits and key names of a person's saved Events filters.</summary>
public static class EventsFiltersConstants
{
    /// <summary>Holds the most values one filter list may carry.</summary>
    public const int MaxValuesPerList = 50;

    /// <summary>Holds the most characters of a region, kind or stage key, WoD Events' own limit.</summary>
    public const int MaxKeyLength = EventsConstants.MaxKeyLength;

    /// <summary>Holds the most characters of a city or source name, WoD Events' own limit.</summary>
    public const int MaxNameLength = EventsConstants.MaxNameLength;

    /// <summary>Holds the most characters of a <c>@platform:name</c> source value.</summary>
    public const int MaxSourceChannelValueLength = MaxNameLength + 11;

    /// <summary>Holds the most bytes of a save's body: every list full, each character escaped, and 4 KB.</summary>
    public const int MaxBodyBytes =
        6 * MaxValuesPerList * (3 * MaxKeyLength + MaxNameLength + MaxSourceChannelValueLength) + 4 * 1024;

    /// <summary>Holds the body's key which carries the filters.</summary>
    public const string FiltersKey = "filters";

    /// <summary>Holds the body's optional key which names the revision the filters were chosen over.</summary>
    public const string ExpectedRevisionKey = "expectedRevision";

    /// <summary>Holds the scope filter's key: where an event happens, as the feed's scope chips name it.</summary>
    public const string RegionsKey = "regions";

    /// <summary>Holds the kind filter's key.</summary>
    public const string KindsKey = "kinds";

    /// <summary>Holds the stage filter's key.</summary>
    public const string StagesKey = "stages";

    /// <summary>Holds the city filter's key.</summary>
    public const string CitiesKey = "cities";

    /// <summary>Holds the source filter's key.</summary>
    public const string SourcesKey = "sources";
}
