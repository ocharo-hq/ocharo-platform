using Microsoft.Extensions.Logging;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Infrastructure.Events.Settings;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Events.Services;

/// <summary>Provides the call to WoD Events with its refusal, its dead session and its upstream failure.</summary>
public sealed partial class EventsCallService(EventsSettings settings, ILogger<EventsCallService> logger)
{
    /// <summary>Calls WoD Events on the configured catalog, unless this service does not serve the route.</summary>
    /// <typeparam name="T">The answer's type.</typeparam>
    /// <param name="catalog">The catalog the route names; null for a route outside any catalog.</param>
    /// <param name="operation">The operation's name, for the log.</param>
    /// <param name="call">The broker call, given the configured catalog.</param>
    /// <returns>Events' answer, the guard's refusal, a 401 for a dead session, else an upstream failure for refused access.</returns>
    public async Task<Result<T>> SendAsync<T>(string? catalog, string operation, Func<string, Task<Result<T>>> call)
        where T : notnull
    {
        if (EventsCatalogGuard.Refusal(settings, catalog) is { } refusal)
            return Result<T>.Fail(refusal);

        var result = await call(settings.Catalog);
        if (result is not Result<T>.Failure
            { Error.Type: AppErrorType.Unauthorized or AppErrorType.ExternalUnauthorized } refused)
            return result;

        if (IsSessionDead(refused.Error))
            return Result<T>.Fail(OcharoEventsErrors.Unauthorized("Your session has ended. Sign in again."));

        LogAccessRefused(operation, refused.Error.Type);
        return Result<T>.Fail(OcharoEventsErrors.Upstream("WoD Events refused this service's access."));
    }

    /// <summary>Tells whether Identity refused the token exchange because the person's session is dead.</summary>
    /// <param name="error">The refusal.</param>
    /// <returns>Whether the refusal is the token endpoint's <c>invalid_grant</c>.</returns>
    private static bool IsSessionDead(AppError error) =>
        // The client gives no typed field: its message ends in the registered grant error.
        error.Type is AppErrorType.ExternalUnauthorized
        && error.Message.EndsWith("(invalid_grant).", StringComparison.Ordinal);

    [LoggerMessage(EventId = 1001, Level = LogLevel.Warning,
        Message = "WoD Events refused access for {Operation} ({ErrorType}); answering 502")]
    private partial void LogAccessRefused(string operation, AppErrorType errorType);
}
