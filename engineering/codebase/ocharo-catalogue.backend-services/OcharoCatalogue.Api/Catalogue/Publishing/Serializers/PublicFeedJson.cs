using System.Text.Json;

namespace OcharoCatalogue.Api.Catalogue.Publishing.Serializers;

/// <summary>Holds the JSON options of the public feed: camelCase, null fields written, as its readers expect.</summary>
/// <remarks>A <c>retail</c> price that is not set is left out instead: the Blog reads it as a number.</remarks>
public static class PublicFeedJson
{
    /// <summary>Holds the ASP.NET web defaults the feed was served with.</summary>
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
