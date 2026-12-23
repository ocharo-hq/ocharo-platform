namespace OcharoCatalogue.Application.Catalogue.Core.Constants;

/// <summary>Holds the machine reasons problem details carry in <c>reason</c>, one per way to go on.</summary>
public static class CatalogueProblemReasons
{
    /// <summary>Holds the member of a problem that carries its reason.</summary>
    public const string Key = "reason";

    /// <summary>Holds the reason of a write on an older revision than the saved one: reload, then save.</summary>
    public const string StaleRevision = "stale_revision";

    /// <summary>Holds the reason of a write that met another one still finishing: send it again.</summary>
    public const string Busy = "busy";

    /// <summary>Holds the reason of a create whose id another item has.</summary>
    public const string AlreadyExists = "already_exists";

    /// <summary>Holds the reason of a design address another design of the language has.</summary>
    public const string SlugTaken = "slug_taken";

    /// <summary>Holds the reason of a publish at an address another design still publishes at.</summary>
    public const string AddressHeld = "address_held";

    /// <summary>Holds the reason of a write to an archived design.</summary>
    public const string Archived = "archived";

    /// <summary>Holds the reason of a restore of a design that is not archived.</summary>
    public const string NotArchived = "not_archived";

    /// <summary>Holds the reason of an image added to a product that already shows it.</summary>
    public const string DuplicateImage = "duplicate_image";

    /// <summary>Holds the reason of a preparation whose products or settings were saved since it was read.</summary>
    public const string ProductsChanged = "products_changed";

    /// <summary>Holds the reason of a publish of a release prepared from an older design or older products.</summary>
    public const string ReleaseOutdated = "release_outdated";

    /// <summary>Holds the reason of a publish or withdrawal of a release that was withdrawn.</summary>
    public const string ReleaseWithdrawn = "release_withdrawn";

    /// <summary>Holds the reason of a withdrawal of a product release a later one replaced.</summary>
    public const string ReleaseNotLive = "release_not_live";

    /// <summary>Holds the reason of putting back a product release whose content was deleted.</summary>
    public const string SnapshotDeleted = "snapshot_deleted";

    /// <summary>Holds the reason of a product publish whose reviewed changes are not the ones it would make.</summary>
    public const string ChangesOutdated = "changes_outdated";

    /// <summary>Holds the reason of a product publish that would show what is live already.</summary>
    public const string NothingChanged = "nothing_changed";

    /// <summary>Holds the reason of a publish that takes something off the public site without saying so.</summary>
    public const string PublicationWouldRemove = "publication_would_remove";

    /// <summary>Holds the reason of the feed's 503 before the first product release.</summary>
    public const string NoProductRelease = "no_product_release";

    /// <summary>Holds the reason of a write refused because it came from another origin.</summary>
    public const string CrossOriginWrite = "cross_origin_write";

    /// <summary>Holds the reason of a sign-in request sent over plain HTTP.</summary>
    public const string HttpsRequired = "https_required";

    /// <summary>Holds the reason of a route refused while the retired SQLite store waits for its import.</summary>
    public const string StorageMoving = "storage_moving";
}
