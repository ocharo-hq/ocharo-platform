using System.Text;
using System.Text.Json;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Domain.Preferences.Models;
using WoW.Two.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Preferences.Parsers;

/// <summary>Parses a save request's JSON body, <c>{ "filters": { "regions": […], "kinds": […], "stages": […], "cities": […],
/// "sources": […] } }</c>, into normalized Events filters.</summary>
/// <remarks>The body is parsed strictly, as UTF-8 JSON with or without a byte order mark. It holds at most <see cref="EventsFiltersConstants.MaxBodyBytes"/> bytes and only the
/// <c>filters</c> object, whose keys are the five lists: an unknown or repeated key, a missing <c>filters</c>, a wrong type
/// (a list that is no array, a value that is no string, a <c>null</c>) and a list of more than
/// <see cref="EventsFiltersConstants.MaxValuesPerList"/> entries are refused. A missing list is empty. Each value is trimmed
/// and must have a length within the facet's limit and contain no control characters;
/// duplicates (ordinal, so case counts) are dropped, the first kept. Malformed input is a validation error, never
/// partial data; an all-empty <c>filters</c> is valid and parses to empty lists.</remarks>
public sealed class EventsFiltersParser
{
    /// <summary>Holds how many levels the body may nest: the object, <c>filters</c> and a list.</summary>
    private const int MaxDepth = 4;

    /// <summary>Holds how many characters of a refused key an error message repeats.</summary>
    private const int MaxEchoedKeyLength = 32;

    /// <summary>Parses a save request's body into the filters it carries.</summary>
    /// <param name="body">The request's UTF-8 body.</param>
    /// <returns>The normalized filters, or the validation error naming the first field the body breaks.</returns>
    public Result<EventsFilters> Parse(ReadOnlyMemory<byte> body)
    {
        if (body.Length > EventsFiltersConstants.MaxBodyBytes)
            return Refused($"body: at most {EventsFiltersConstants.MaxBodyBytes} bytes.");
        try
        {
            // The document reader takes no byte order mark; a client that sends one is read as the one that does not.
            var json = body.Span.StartsWith(Encoding.UTF8.Preamble) ? body[Encoding.UTF8.Preamble.Length..] : body;
            using var document = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = MaxDepth });
            return ParseBody(document.RootElement);
        }
        catch (Exception exception) when (exception is JsonException or InvalidOperationException)
        {
            // A JSON syntax error, nesting too deep, or a string that is no valid text (a lone surrogate escape).
            return Refused("body: expected JSON such as { \"filters\": { \"cities\": [\"Tashkent\"] } }.");
        }
    }

    private static Result<EventsFilters> ParseBody(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
            return Refused("body: expected a JSON object.");
        JsonElement? filters = null;
        foreach (var property in root.EnumerateObject())
        {
            if (property.Name != EventsFiltersConstants.FiltersKey)
                return Refused($"{Echo(property.Name)}: unknown key.");
            if (filters is not null)
                return Refused($"{EventsFiltersConstants.FiltersKey}: repeated key.");
            filters = property.Value;
        }
        if (filters is not { ValueKind: JsonValueKind.Object } found)
            return Refused($"{EventsFiltersConstants.FiltersKey}: an object is required.");
        return ParseFilters(found);
    }

    private static Result<EventsFilters> ParseFilters(JsonElement filters)
    {
        var lists = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        foreach (var property in filters.EnumerateObject())
        {
            if (property.Name is not (EventsFiltersConstants.RegionsKey or EventsFiltersConstants.KindsKey
                or EventsFiltersConstants.StagesKey or EventsFiltersConstants.CitiesKey or EventsFiltersConstants.SourcesKey))
                return Refused($"{EventsFiltersConstants.FiltersKey}.{Echo(property.Name)}: unknown key.");
            if (lists.ContainsKey(property.Name))
                return Refused($"{EventsFiltersConstants.FiltersKey}.{property.Name}: repeated key.");
            var list = ParseList(property.Name, property.Value);
            if (list.IsFailure(out var error, out var values))
                return Result<EventsFilters>.Fail(error);
            lists[property.Name] = values;
        }
        return Result<EventsFilters>.Ok(new EventsFilters
        {
            Regions = lists.GetValueOrDefault(EventsFiltersConstants.RegionsKey) ?? [],
            Kinds = lists.GetValueOrDefault(EventsFiltersConstants.KindsKey) ?? [],
            Stages = lists.GetValueOrDefault(EventsFiltersConstants.StagesKey) ?? [],
            Cities = lists.GetValueOrDefault(EventsFiltersConstants.CitiesKey) ?? [],
            Sources = lists.GetValueOrDefault(EventsFiltersConstants.SourcesKey) ?? [],
        });
    }

    private static Result<IReadOnlyList<string>> ParseList(string key, JsonElement list)
    {
        var path = $"{EventsFiltersConstants.FiltersKey}.{key}";
        if (list.ValueKind != JsonValueKind.Array)
            return Refused<IReadOnlyList<string>>($"{path}: an array of strings is required.");
        if (list.GetArrayLength() > EventsFiltersConstants.MaxValuesPerList)
            return Refused<IReadOnlyList<string>>($"{path}: at most {EventsFiltersConstants.MaxValuesPerList} values.");
        var values = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var index = 0;
        foreach (var item in list.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String)
                return Refused<IReadOnlyList<string>>($"{path}[{index}]: a string is required.");
            var value = item.GetString()!.Trim();
            var maxLength = key == EventsFiltersConstants.SourcesKey && value.StartsWith('@')
                ? EventsFiltersConstants.MaxSourceChannelValueLength
                : EventsFiltersConstants.MaxValueLength;
            if (value.Length == 0 || value.Length > maxLength)
                return Refused<IReadOnlyList<string>>($"{path}[{index}]: 1 to {maxLength} characters are required.");
            if (value.Any(char.IsControl))
                return Refused<IReadOnlyList<string>>($"{path}[{index}]: control characters are not allowed.");
            if (seen.Add(value))
                values.Add(value);
            index++;
        }
        return Result<IReadOnlyList<string>>.Ok(values);
    }

    /// <summary>Shortens a refused key so an error message never repeats a long body fragment.</summary>
    private static string Echo(string key) =>
        key.Length <= MaxEchoedKeyLength ? key : key[..MaxEchoedKeyLength] + "…";

    private static Result<EventsFilters> Refused(string message) => Refused<EventsFilters>(message);

    private static Result<T> Refused<T>(string message) where T : notnull => Result<T>.Fail(OcharoEventsErrors.Invalid(message));
}
