import type { PriceTier, ProductPricing } from './CatalogueModels';

/** Defines the two quantity bands a changed price is saved in. */
export const QuantityBand = {
  /** Refers to one to nine pieces. */
  Retail: 'retail',
  /** Refers to ten pieces and more. */
  Wholesale: 'wholesale',
} as const;

export type QuantityBand = (typeof QuantityBand)[keyof typeof QuantityBand];

/** @internal The quantities each band covers. */
const BandQuantities: Readonly<Record<QuantityBand, Omit<PriceTier, 'unitPrice'>>> = {
  [QuantityBand.Retail]: { minimumQuantity: 1, maximumQuantity: 9 },
  [QuantityBand.Wholesale]: { minimumQuantity: 10, maximumQuantity: null },
};

/** Extends `ProductPricing` for the two bands the API takes. */
export const PricingExtensions = {
  /** Reads a band's price; null when no range of the sheet starts where the band does. */
  priceOf(pricing: ProductPricing | null, band: QuantityBand): number | null {
    const { minimumQuantity } = BandQuantities[band];
    return pricing?.tiers.find((tier) => tier.minimumQuantity === minimumQuantity)?.unitPrice ?? null;
  },

  /** Whether two stored prices are one; a band without a price is saved as 0. */
  isSamePrice(one: number | null, other: number | null): boolean {
    return (one ?? 0) === (other ?? 0);
  },

  /** Whether the sheet's ranges are the two bands already. */
  isStandard(pricing: ProductPricing): boolean {
    const covers = (band: QuantityBand) =>
      pricing.tiers.some(
        (tier) =>
          tier.minimumQuantity === BandQuantities[band].minimumQuantity &&
          tier.maximumQuantity === BandQuantities[band].maximumQuantity,
      );
    return pricing.tiers.length === 2 && covers(QuantityBand.Retail) && covers(QuantityBand.Wholesale);
  },

  /** Prices both bands as a draft: a band left out keeps its price, and one that never had a price is 0. */
  withPrices(pricing: ProductPricing | null, prices: Partial<Record<QuantityBand, number>> = {}): ProductPricing {
    const tier = (band: QuantityBand): PriceTier => ({
      ...BandQuantities[band],
      unitPrice: prices[band] ?? PricingExtensions.priceOf(pricing, band) ?? 0,
    });
    return {
      wording: null,
      ...pricing,
      currency: 'UZS',
      status: 'draft',
      tiers: [tier(QuantityBand.Retail), tier(QuantityBand.Wholesale)],
    };
  },
} as const;
