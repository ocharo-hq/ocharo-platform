using System.Text.Json;
using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;

namespace OcharoCatalogue.Infrastructure.Catalogue.Designs.Extensions;

/// <summary>Extends design input with reads that refuse a value breaking its rule.</summary>
public static class DesignRuleExtensions
{
    /// <summary>Refuses the request with <paramref name="message"/> unless <paramref name="valid"/>.</summary>
    /// <param name="valid">Whether the rule holds.</param>
    /// <param name="message">The rule, as the person reads it.</param>
    public static void Require(bool valid, string message)
    {
        if (!valid)
        {
            throw CatalogueErrors.Invalid(message).ToException();
        }
    }

    /// <summary>Gets a text property, checked for length and control characters.</summary>
    /// <param name="value">The JSON object.</param>
    /// <param name="key">The property name.</param>
    /// <param name="max">The longest text accepted.</param>
    /// <param name="empty">Whether blank text and line breaks are accepted.</param>
    public static string RequireText(
        this JsonElement value,
        string key,
        int max = 160,
        bool empty = false)
    {
        Require(
            value.ValueKind == JsonValueKind.Object
            && value.TryGetProperty(key, out var property)
            && property.ValueKind == JsonValueKind.String,
            $"Catalogue {key} must be text.");
        var result = value.GetProperty(key).GetString()!;
        Require(
            result.Length <= max
            && (empty || !string.IsNullOrWhiteSpace(result))
            && !result.Any(character => character == '\0' || (!empty && char.IsControl(character))),
            $"Catalogue {key} is invalid.");
        return result;
    }

    /// <summary>Gets a number property, checked against a range.</summary>
    /// <param name="value">The JSON object.</param>
    /// <param name="key">The property name.</param>
    /// <param name="min">The smallest number accepted.</param>
    /// <param name="max">The largest number accepted.</param>
    public static double RequireNumber(
        this JsonElement value,
        string key,
        double min,
        double max)
    {
        Require(
            value.TryGetProperty(key, out var property)
            && property.ValueKind == JsonValueKind.Number
            && property.TryGetDouble(out var number)
            && double.IsFinite(number)
            && number >= min
            && number <= max,
            $"Catalogue {key} is invalid.");
        return value.GetProperty(key).GetDouble();
    }

    /// <summary>Gets a boolean property.</summary>
    /// <param name="value">The JSON object.</param>
    /// <param name="key">The property name.</param>
    public static bool RequireFlag(this JsonElement value, string key)
    {
        if (value.TryGetProperty(key, out var property)
            && property.ValueKind is JsonValueKind.True or JsonValueKind.False)
        {
            return property.GetBoolean();
        }

        throw CatalogueErrors.Invalid($"Catalogue {key} must be a boolean.").ToException();
    }

    /// <summary>Gets a page or element id property: letters, digits, hyphens and underscores.</summary>
    /// <param name="value">The JSON object.</param>
    /// <param name="ids">The ids seen so far; the id joins them.</param>
    /// <param name="message">The rule, as the person reads it.</param>
    public static string RequirePageId(
        this JsonElement value,
        HashSet<string> ids,
        string message)
    {
        var id = value.RequireText("id", 100);
        Require(
            id.All(character => char.IsAsciiLetterOrDigit(character) || character is '-' or '_') && ids.Add(id),
            message);
        return id;
    }

    /// <summary>Gets the distinct product ids of the <c>productIds</c> property.</summary>
    /// <param name="value">The JSON object.</param>
    /// <param name="max">The most ids accepted.</param>
    public static IReadOnlyList<string> RequireProductIds(this JsonElement value, int max)
    {
        Require(
            value.TryGetProperty("productIds", out var array)
            && array.ValueKind == JsonValueKind.Array
            && array.GetArrayLength() <= max,
            "Product IDs must be an array.");
        var result = array.EnumerateArray()
            .Select(item => item.ValueKind == JsonValueKind.String ? item.GetString()! : "")
            .ToArray();
        Require(
            result.All(id => id.Length is > 0 and <= 120 && CatalogueSlug.IsValid(id))
            && result.Distinct().Count() == result.Length,
            "Product IDs must be distinct valid slugs.");
        return result;
    }

    /// <summary>Tells whether a value is a product revision: a whole number from 1.</summary>
    /// <param name="value">The JSON value.</param>
    public static bool IsRevision(this JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var revision) && revision > 0;
    }
}
