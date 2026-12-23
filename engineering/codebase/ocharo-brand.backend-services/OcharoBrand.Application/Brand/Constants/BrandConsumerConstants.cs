using System.Collections.Frozen;

namespace OcharoBrand.Application.Brand.Constants;

/// <summary>Holds the apps the public kit records as its consumers.</summary>
public static class BrandConsumerConstants
{
    /// <summary>Holds the names an Ocharo app may identify itself with.</summary>
    public static readonly FrozenSet<string> Apps = new[]
    {
        "atlas", "blog", "brand", "catalogue", "desk", "editorial", "events", "marketing", "studio", "wear",
    }.ToFrozenSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>Holds how long one app's unchanged reads go unrecorded.</summary>
    public static readonly TimeSpan TouchInterval = TimeSpan.FromMinutes(1);
}
