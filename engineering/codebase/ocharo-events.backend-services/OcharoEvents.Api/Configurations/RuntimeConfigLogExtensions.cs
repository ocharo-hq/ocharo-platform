namespace OcharoEvents.Api.Configurations;

/// <summary>Extends a logger with the runtime config's events.</summary>
internal static partial class RuntimeConfigLogExtensions
{
    /// <summary>Records the configured app addresses the runtime config leaves out.</summary>
    /// <param name="logger">The host's logger.</param>
    /// <param name="settingKeys">The settings' keys, comma separated.</param>
    [LoggerMessage(EventId = 1201, Level = LogLevel.Warning,
        Message = "Runtime config leaves out {SettingKeys}; each must be a plain HTTPS address")]
    internal static partial void AddressesRejected(this ILogger logger, string settingKeys);
}
