namespace OcharoEvents.Persistence;

/// <summary>Names the Events service's place in the product database: its migration set and its schemas.</summary>
public static class EventsDatabaseConstants
{
    /// <summary>Holds the settings key of the product database's connection string.</summary>
    public const string ConnectionStringName = "Database";

    /// <summary>The service's migration set, its history, lock and owner marker.</summary>
    public const string MigrationSetName = "ocharo_events";

    /// <summary>Holds the set's schema, with the Data Protection key ring and the saved Events filters.</summary>
    public const string Schema = "ocharo_events";

    /// <summary>Holds the BFF session cache's schema, apart from every other app's cache.</summary>
    public const string CacheSchema = "ocharo_events_cache";

    /// <summary>The resource prefix of the set's embedded <c>NNN-name/</c> folders.</summary>
    public const string MigrationResourcePrefix = "OcharoEvents/Migrations/";

    /// <summary>Holds the set's advisory lock, apart from every other set's (the API's port, 8290).</summary>
    public const long AdvisoryLockId = 8_290_001;
}
