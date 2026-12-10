namespace OcharoEvents.Application.Preferences.Constants;

/// <summary>Holds the limits and key names of a person's saved Events filters.</summary>
public static class EventsFiltersConstants
{
    /// <summary>Holds the most bytes a save request's body may carry.</summary>
    public const int MaxBodyBytes = 8 * 1024;

    /// <summary>Holds the most values one filter list may carry.</summary>
    public const int MaxValuesPerList = 50;

    /// <summary>Holds the most characters one value may carry, once trimmed.</summary>
    public const int MaxValueLength = 64;

    /// <summary>Holds a full Events source name with its channel prefix.</summary>
    public const int MaxSourceChannelValueLength = 211;

    /// <summary>Holds the body's one key, which carries the filters.</summary>
    public const string FiltersKey = "filters";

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
