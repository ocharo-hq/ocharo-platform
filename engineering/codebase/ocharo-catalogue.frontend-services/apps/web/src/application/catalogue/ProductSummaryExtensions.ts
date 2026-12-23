import type { ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { PriceBand } from './UseProductList';

/** Represents one product's price before and after a percentage change. */
export interface PriceExample {
  readonly id: string;
  readonly before: number;
  readonly after: number;
}

/** Extends `ProductSummary` for a bulk price change. */
export const ProductSummaryExtensions = {
  /** Works the change through for the first product that shows a price in the band; null when none does. */
  priceExample(
    products: readonly ProductSummary[],
    percent: number,
    band: PriceBand,
    roundTo: number,
  ): PriceExample | null {
    for (const { id, retailPrice, wholesalePrice } of products) {
      const before =
        band === PriceBand.Wholesale
          ? wholesalePrice
          : band === PriceBand.Retail
            ? retailPrice
            : (retailPrice ?? wholesalePrice);
      // The server rounds half away from zero; prices and the factor are never negative here.
      if (before)
        return { id, before, after: Math.max(0, Math.round((before * (100 + percent)) / (100 * roundTo)) * roundTo) };
    }
    return null;
  },
} as const;
