namespace BrandWorkspace.Api.Configurations;

/// <summary>Extends the host's logger with the events startup wiring records.</summary>
internal static partial class HostLogExtensions
{
    [LoggerMessage(EventId = 8300, Level = LogLevel.Warning,
        Message = "Runtime config leaves out {SettingKeys}: each must be a plain HTTPS address")]
    public static partial void RuntimeConfigSettingsLeftOut(this ILogger logger, string settingKeys);

    [LoggerMessage(EventId = 8301, Level = LogLevel.Warning, Message = "Database not reached ({ExceptionType}), "
        + "attempt {Attempt} of {MaxAttempts}; it retries in {DelayMs}ms")]
    public static partial void DatabaseConnectRetried(
        this ILogger logger, string exceptionType, int attempt, int maxAttempts, long delayMs);
}
