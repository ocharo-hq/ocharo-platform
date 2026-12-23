namespace OcharoCatalogue.Persistence;

/// <summary>Names Catalogue's place in the product database: its migration set, schemas and advisory locks.</summary>
public static class CatalogueDatabaseConstants
{
    /// <summary>The settings key of the product database's connection string, filled per target by Wheelhouse.</summary>
    public const string ConnectionStringName = "Database";

    /// <summary>Catalogue's migration set, its history, lock and owner marker.</summary>
    public const string MigrationSetName = "catalogue";

    /// <summary>The schema Catalogue's set owns in the shared product database.</summary>
    public const string Schema = "catalogue";

    /// <summary>The schema of Catalogue's BFF session cache, apart from Desk's <c>cache</c> and Studio's
    /// <c>studio_cache</c>: a cache set claims its schema.</summary>
    public const string CacheSchema = "catalogue_cache";

    /// <summary>The resource prefix of the set's embedded <c>NNN-name/</c> folders.</summary>
    public const string MigrationResourcePrefix = "OcharoCatalogue/Migrations/";

    /// <summary>The advisory lock of Catalogue's set, apart from every other set in the product database.</summary>
    public const long AdvisoryLockId = 8_278_001;

    /// <summary>The advisory lock that orders a settings save against product writes of a garment type.</summary>
    public const long SettingsLockId = 8_278_002;

    /// <summary>The advisory lock that lets one product release be published or withdrawn at a time.</summary>
    public const long ProductReleaseLockId = 8_278_003;

    /// <summary>The name a product revision carries, beside no subject, when the host saved it itself.</summary>
    public const string HostName = "Catalogue";
}
