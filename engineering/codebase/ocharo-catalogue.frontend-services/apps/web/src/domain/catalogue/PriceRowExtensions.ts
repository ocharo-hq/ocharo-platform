import type { ProductDetail, ProductSummary } from './CatalogueModels';
import { PricingExtensions, QuantityBand } from './PricingExtensions';
import { ProductNameExtensions } from './ProductNameExtensions';

/** Extends a price list's row for the sheet of both bands. */
export const PriceRowExtensions = {
  /** Reads a band's price; null when the product has none in it. */
  priceOf(row: Pick<ProductSummary, 'retailPrice' | 'wholesalePrice'>, band: QuantityBand): number | null {
    return band === QuantityBand.Retail ? row.retailPrice : row.wholesalePrice;
  },

  /** Takes the price, status, name and revision of `detail` into the row. */
  withDetail(row: ProductSummary, detail: ProductDetail): ProductSummary {
    const { document } = detail;
    return {
      ...row,
      garmentType: document.garmentType,
      status: document.status,
      names: ProductNameExtensions.listed(document.locales),
      retailPrice: PricingExtensions.priceOf(document.pricing, QuantityBand.Retail),
      wholesalePrice: PricingExtensions.priceOf(document.pricing, QuantityBand.Wholesale),
      pricingStatus: document.pricing?.status ?? null,
      revision: detail.revision,
      updatedAt: detail.updatedAt,
    };
  },
} as const;
