using System.Text.Json.Serialization;

namespace OcharoCatalogue.Application.Catalogue.ProductReleases.Enums;

/// <summary>Defines what a save that names a person was of.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<PersonSaveType>))]
public enum PersonSaveType
{
    /// <summary>A product revision.</summary>
    Product,

    /// <summary>A collection.</summary>
    Collection,

    /// <summary>The deletion of a collection.</summary>
    CollectionDeletion,

    /// <summary>The settings.</summary>
    Settings,
}
