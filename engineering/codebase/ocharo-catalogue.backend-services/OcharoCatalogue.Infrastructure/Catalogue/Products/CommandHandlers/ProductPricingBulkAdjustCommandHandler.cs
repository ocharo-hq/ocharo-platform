using OcharoCatalogue.Application.Catalogue.Core.Constants;
using OcharoCatalogue.Application.Catalogue.Core.Errors;
using OcharoCatalogue.Application.Catalogue.Products.Commands;
using OcharoCatalogue.Application.Catalogue.Products.Models;
using OcharoCatalogue.Domain.Catalogue.Models;
using OcharoCatalogue.Infrastructure.Catalogue.Core.Policies;
using OcharoCatalogue.Infrastructure.Catalogue.Products.FoundationServices;
using OcharoCatalogue.Infrastructure.Catalogue.Products.Models;
using WoD.Sdk.Beta.Be.Foundation.Errors;
using WoD.Sdk.Beta.Be.Mediator.Cqrs;
using WoD.Sdk.Beta.Be.Mediator.Result;

namespace OcharoCatalogue.Infrastructure.Catalogue.Products.CommandHandlers;

/// <summary>Handles <see cref="ProductPricingBulkAdjustCommand"/>.</summary>
public sealed class ProductPricingBulkAdjustCommandHandler(ProductSaveService products)
    : ICommandHandler<ProductPricingBulkAdjustCommand, AppResult<BulkResult>>
{
    /// <inheritdoc />
    public async ValueTask<AppResult<BulkResult>> HandleAsync(
        ProductPricingBulkAdjustCommand request,
        CancellationToken ct)
    {
        var input = request.Input;
        if (Problem(input) is { } problem)
        {
            return AppResult<BulkResult>.Fail(problem);
        }

        var result = await products.UpdateRangeAsync(
            input.ProductIds,
            document => Decide(document, input),
            ct);
        return AppResult<BulkResult>.Ok(result);
    }

    private static AppError? Problem(BulkPricingInput input)
    {
        if (input.Mode is not ("percent" or "add"))
        {
            return CatalogueErrors.Invalid("Mode must be 'percent' or 'add'.");
        }

        if (input.RoundTo is < 1 or > 1_000_000)
        {
            return CatalogueErrors.Invalid("Rounding must be between 1 and 1,000,000.");
        }

        if (input.Mode == "percent" && input.Value is < -90 or > 500)
        {
            return CatalogueErrors.Invalid("Percent change must be between -90 and 500.");
        }

        if (input.Mode == "add" && Math.Abs(input.Value) > CatalogueBounds.MaximumUnitPrice)
        {
            return CatalogueErrors.Invalid("Price change is out of range.");
        }

        if (input.Tier is not (null or "retail" or "wholesale"))
        {
            return CatalogueErrors.Invalid("Tier must be retail, wholesale or empty for all.");
        }

        return null;
    }

    private static ProductBulkDecision Decide(ProductDocument document, BulkPricingInput input)
    {
        if (document.Pricing is not { Tiers.Count: > 0 } pricing)
        {
            return ProductBulkDecision.Refused("no price recorded");
        }

        if (!ProductPublicationEligibility.StandardBands(pricing.Tiers))
        {
            return ProductBulkDecision.Refused("confirm the 1–9 and 10+ price bands first");
        }

        var bulkStart = pricing.Tiers.Max(tier => tier.MinimumQuantity);
        var tiers = pricing.Tiers
            .Select(tier => Adjust(
                tier,
                input,
                bulkStart))
            .ToList();
        if (!ProductPublicationEligibility.ValidTiers(tiers))
        {
            return ProductBulkDecision.Refused("adjusted price is out of range");
        }

        if (tiers.SequenceEqual(pricing.Tiers))
        {
            return ProductBulkDecision.None;
        }

        var next = document with { Pricing = pricing with { Tiers = tiers, Status = PricingStatus.Draft } };
        var summary = input.Mode == "percent"
            ? $"Prices {input.Value:+0.##;-0.##}%"
            : $"Prices {input.Value:+0;-0} UZS";
        return ProductBulkDecision.To(next, summary);
    }

    private static PriceTier Adjust(
        PriceTier tier,
        BulkPricingInput input,
        int bulkStart)
    {
        var applies = input.Tier switch
        {
            "retail" => tier.MinimumQuantity == 1,
            "wholesale" => tier.MinimumQuantity == bulkStart && bulkStart > 1,
            _ => true,
        };
        if (!applies)
        {
            return tier;
        }

        var raw = input.Mode == "percent" ? tier.UnitPrice * (100 + input.Value) / 100 : tier.UnitPrice + input.Value;
        var rounded = Math.Round(raw / input.RoundTo, MidpointRounding.AwayFromZero) * input.RoundTo;

        // Capped one past the highest price: the tier check then refuses it, and the cast cannot overflow.
        var capped = Math.Clamp(
            rounded,
            0,
            CatalogueBounds.MaximumUnitPrice + 1);
        return tier with { UnitPrice = (long)capped };
    }
}
