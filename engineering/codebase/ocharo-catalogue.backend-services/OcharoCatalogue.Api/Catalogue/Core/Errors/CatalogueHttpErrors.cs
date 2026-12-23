using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using WoD.Sdk.Beta.Be.Foundation.Errors;

namespace OcharoCatalogue.Api.Catalogue.Core.Errors;

/// <summary>Creates the errors the catalogue's HTTP boundary refuses a request with before any handler runs; each
/// carries its machine reason as a problem extension.</summary>
public static class CatalogueHttpErrors
{
    /// <summary>Creates the error of a browser write sent from an origin the catalogue does not trust.</summary>
    public static AppError CrossOriginWrite()
    {
        return CatalogueErrors.Reasoned(
            AppErrorType.Forbidden,
            "Cross-origin writes are disabled.",
            CatalogueProblemReasons.CrossOriginWrite);
    }

    /// <summary>
    /// Creates the error of a sign-in request sent over plain HTTP, where the secure cookie cannot hold.
    /// </summary>
    public static AppError HttpsRequired()
    {
        return CatalogueErrors.Reasoned(
            AppErrorType.Validation,
            "HTTPS is required.",
            CatalogueProblemReasons.HttpsRequired);
    }

    /// <summary>Creates the error of a catalogue route asked while the retired SQLite store waits for
    /// <c>import-sqlite</c>.</summary>
    public static AppError StorageMoving()
    {
        return CatalogueErrors.Reasoned(
            AppErrorType.ExternalUnavailable,
            "Catalogue storage is moving. Try again in a few minutes.",
            CatalogueProblemReasons.StorageMoving);
    }
}
