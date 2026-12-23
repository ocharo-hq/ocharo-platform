using System.Globalization;
using System.Text.Json;
using OcharoEvents.Application.Events.Errors;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Foundation.Serialization;

namespace OcharoEvents.Api.Events.Models;

/// <summary>Extends the mirror's query binding with the value formats WoD Events' routes read.</summary>
internal static class EventsQueryValues
{
    /// <summary>Holds the most characters an instant may have, as WoD Events reads it.</summary>
    private const int MaxInstantLength = 40;

    /// <summary>Reads an enum's wire name.</summary>
    /// <param name="name">The query parameter, for the error.</param>
    /// <param name="value">The text sent; empty is no filter.</param>
    /// <param name="parsed">The value read.</param>
    /// <returns>The validation error for an unknown wire name; none otherwise.</returns>
    public static AppError? TryEnum<TEnum>(string name, string? value, out TEnum? parsed) where TEnum : struct, Enum
    {
        parsed = null;
        if (string.IsNullOrWhiteSpace(value))
            return null;
        try
        {
            parsed = JsonSerializer.Deserialize<TEnum>(JsonSerializer.Serialize(value), JsonOptionsConstants.Default);
            return null;
        }
        catch (JsonException)
        {
            return OcharoEventsErrors.Invalid($"{name}: '{value}' is not a known value.");
        }
    }

    /// <summary>Reads a day.</summary>
    /// <param name="name">The query parameter, for the error.</param>
    /// <param name="value">The text sent; empty is no filter.</param>
    /// <param name="parsed">The value read.</param>
    /// <returns>The validation error for a text that is no <c>yyyy-MM-dd</c> day; none otherwise.</returns>
    public static AppError? TryDay(string name, string? value, out DateOnly? parsed)
    {
        parsed = null;
        if (string.IsNullOrWhiteSpace(value))
            return null;
        if (DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day))
        {
            parsed = day;
            return null;
        }
        return OcharoEventsErrors.Invalid($"{name}: use a day such as 2026-12-03.");
    }

    /// <summary>Reads an instant.</summary>
    /// <param name="name">The query parameter, for the error.</param>
    /// <param name="value">The text sent; empty is no filter.</param>
    /// <param name="parsed">The value read.</param>
    /// <returns>The validation error for a text that is no ISO 8601 instant; none otherwise.</returns>
    public static AppError? TryInstant(string name, string? value, out DateTimeOffset? parsed)
    {
        parsed = null;
        if (string.IsNullOrWhiteSpace(value))
            return null;
        if (value.Length <= MaxInstantLength && value.Contains('T')
            && DateTimeOffset.TryParse(
                value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var instant))
        {
            parsed = instant.ToUniversalTime();
            return null;
        }
        return OcharoEventsErrors.Invalid($"{name}: use an instant such as 2026-11-19T00:00:00Z.");
    }
}
