using System.Text;
using System.Text.Json;
using OcharoEvents.Application.Events.Errors;
using OcharoEvents.Application.Preferences.Constants;
using OcharoEvents.Application.Preferences.Models;
using OcharoEvents.Domain.Preferences.Models;
using WoD.Sdk.Beta.Be.Foundation.Results;

namespace OcharoEvents.Infrastructure.Preferences.Parsers;

/// <summary>Parses a save request's strict JSON body into normalized Events filters and the named revision.</summary>
/// <remarks>The accepted shape and limits are in <c>Preferences/Preferences.md</c> of the API project.</remarks>
public sealed class EventsFiltersParser
{
    /// <summary>Holds how many levels the body may nest: the object, <c>filters</c> and a list.</summary>
    private const int MaxDepth = 4;

    /// <summary>Holds how many characters of a refused key an error message repeats.</summary>
    private const int MaxEchoedKeyLength = 32;

    /// <summary>Parses a save request's body into what it asks to save.</summary>
    /// <param name="body">The request's UTF-8 body.</param>
    /// <returns>The normalized save, or the validation error naming the first field the body breaks.</returns>
    public Result<EventsFiltersSaveModel> Parse(ReadOnlyMemory<byte> body)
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

    private static Result<EventsFiltersSaveModel> ParseBody(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object)
            return Refused("body: expected a JSON object.");
        JsonElement? filters = null;
        JsonElement? expected = null;
        foreach (var property in root.EnumerateObject())
        {
            switch (property.Name)
            {
                case EventsFiltersConstants.FiltersKey when filters is null:
                    filters = property.Value;
                    break;
                case EventsFiltersConstants.ExpectedRevisionKey when expected is null:
                    expected = property.Value;
                    break;
                case EventsFiltersConstants.FiltersKey or EventsFiltersConstants.ExpectedRevisionKey:
                    return Refused($"{property.Name}: repeated key.");
                default:
                    return Refused($"{Echo(property.Name)}: unknown key.");
            }
        }
        if (filters is not { ValueKind: JsonValueKind.Object } found)
            return Refused($"{EventsFiltersConstants.FiltersKey}: an object is required.");
        long? revision = null;
        if (expected is { } named)
        {
            if (named.ValueKind != JsonValueKind.Number || !named.TryGetInt64(out var number) || number < 0)
                return Refused($"{EventsFiltersConstants.ExpectedRevisionKey}: a whole number of 0 or more is required.");
            revision = number;
        }

        if (ParseFilters(found).IsFailure(out var error, out var parsed))
            return Result<EventsFiltersSaveModel>.Fail(error);
        return Result<EventsFiltersSaveModel>.Ok(new EventsFiltersSaveModel { Filters = parsed, ExpectedRevision = revision });
    }

    private static Result<EventsFilters> ParseFilters(JsonElement filters)
    {
        var lists = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        foreach (var property in filters.EnumerateObject())
        {
            if (property.Name is not (EventsFiltersConstants.RegionsKey or EventsFiltersConstants.KindsKey
                or EventsFiltersConstants.StagesKey or EventsFiltersConstants.CitiesKey or EventsFiltersConstants.SourcesKey))
                return Refused<EventsFilters>($"{EventsFiltersConstants.FiltersKey}.{Echo(property.Name)}: unknown key.");
            if (lists.ContainsKey(property.Name))
                return Refused<EventsFilters>($"{EventsFiltersConstants.FiltersKey}.{property.Name}: repeated key.");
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
            var maxLength = MaxLengthOf(key, value);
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

    /// <summary>Gets how long one value of a list may be: WoD Events' own limit for that kind of value.</summary>
    /// <param name="key">The list's key.</param>
    /// <param name="value">The trimmed value.</param>
    /// <returns>The most characters.</returns>
    private static int MaxLengthOf(string key, string value) => key switch
    {
        EventsFiltersConstants.CitiesKey => EventsFiltersConstants.MaxNameLength,
        EventsFiltersConstants.SourcesKey => value.StartsWith('@')
            ? EventsFiltersConstants.MaxSourceChannelValueLength
            : EventsFiltersConstants.MaxNameLength,
        _ => EventsFiltersConstants.MaxKeyLength,
    };

    /// <summary>Shortens a refused key so an error message never repeats a long body fragment.</summary>
    /// <param name="key">The refused key.</param>
    /// <returns>The key, cut when long.</returns>
    private static string Echo(string key) =>
        key.Length <= MaxEchoedKeyLength ? key : key[..MaxEchoedKeyLength] + "…";

    private static Result<EventsFiltersSaveModel> Refused(string message) => Refused<EventsFiltersSaveModel>(message);

    private static Result<T> Refused<T>(string message) where T : notnull => Result<T>.Fail(OcharoEventsErrors.Invalid(message));
}
