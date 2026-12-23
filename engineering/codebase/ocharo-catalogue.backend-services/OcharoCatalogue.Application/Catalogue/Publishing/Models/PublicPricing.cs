using System.Text.Json.Serialization;
using OcharoCatalogue.Domain.Catalogue.Models;

namespace OcharoCatalogue.Application.Catalogue.Publishing.Models;

/// <summary>Represents the public pricing of a product; a band without a price is left out.</summary>
/// <param name="Currency">The currency of every price.</param>
/// <param name="Status">The status of the price sheet.</param>
/// <param name="Retail">The price from one piece; left out of the JSON when none is set.</param>
/// <param name="Wholesale">The price from ten pieces; none when none is set.</param>
/// <param name="Tiers">The bands that hold a price.</param>
/// <param name="Wording">The words shown beside the prices.</param>
public sealed record PublicPricing(
    string Currency,
    string Status,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? Retail,
    long? Wholesale,
    IReadOnlyList<PriceTier> Tiers,
    string? Wording);
