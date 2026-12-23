namespace OcharoCatalogue.Domain.Catalogue.Models;

/// <summary>Per-piece pricing by order quantity.</summary>
public sealed record ProductPricing(string Currency, string Status, IReadOnlyList<PriceTier> Tiers, string? Wording)
{
    /// <summary>The single-piece (retail) unit price, if a tier starts at one.</summary>
    /// <remarks>Read while a request is still unchecked, so it passes over missing and null tiers.</remarks>
    public long? RetailPrice => Tiers?.FirstOrDefault(tier => tier?.MinimumQuantity == 1)?.UnitPrice;

    /// <summary>The unit price of the band that starts at ten pieces, or null when none does.</summary>
    /// <remarks>Read while a request is still unchecked, so it passes over missing and null tiers.</remarks>
    public long? WholesalePrice => Tiers?.FirstOrDefault(tier => tier?.MinimumQuantity == 10)?.UnitPrice;

    /// <summary>The lowest unit price across all tiers, which the public feed sends as wholesale.</summary>
    /// <remarks>Read while a request is still unchecked, so it passes over missing and null tiers.</remarks>
    public long? LowestPrice => Tiers?.Min(tier => tier?.UnitPrice);
}
