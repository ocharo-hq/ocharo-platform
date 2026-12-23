using OcharoTrends.Domain.Trends.Models;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Web.ExceptionHandling.Factories;

namespace OcharoTrends.Application.Trends.Errors;

/// <summary>Builds the Trends review failures.</summary>
public static class TrendsErrors
{
    /// <summary>A save over a stale version; its problem carries the stored video as `current`.</summary>
    public static AppError ReviewConflict(Video current) => AppError.Of(
        AppErrorType.Conflict,
        "This review changed since you opened it.",
        new Dictionary<string, object?>
        {
            [AppErrorProblemDetailsFactory.ExtensionsMetadataKey] = new Dictionary<string, object?> { ["current"] = current },
        });
}
