import type { ProductDetail, StockRow } from './CatalogueModels';
import { MergeExtensions } from './MergeExtensions';
import { ProductNameExtensions } from './ProductNameExtensions';

/** One stock fact two versions of a row disagree on; a size carries quantities, the others a switch. */
export interface StockDifference {
  readonly key: string;
  readonly field: 'size' | 'tracked' | 'madeToOrder';
  readonly size: string | null;
  readonly mine: number | boolean | null;
  readonly theirs: number | boolean | null;
}

/** Represents what a product's stock is edited as, on the sheet or in the product editor. */
export type StockFacts = Pick<StockRow, 'sizes' | 'stock' | 'madeToOrder'>;

/** @internal The quantities in size order, so that the order they arrived in never reads as an edit. */
function quantities(stock: Record<string, number> | null) {
  return (
    stock &&
    Object.keys(stock)
      .sort()
      .map((size) => [size, stock[size]])
  );
}

/** Extends `StockRow` for the stock sheet's saves. */
export const StockRowExtensions = {
  /** Serializes what the sheet edits. */
  snapshot(row: StockRow): string {
    return JSON.stringify([row.madeToOrder, quantities(row.stock)]);
  },

  /** Builds the sheet row of a single product read, which carries no preview of its own. */
  fromDetail(detail: ProductDetail, previewUrl: string | null): StockRow {
    const { id, garmentType, status, locales, sizes, stock, madeToOrder, availability } = detail.document;
    return {
      id,
      garmentType,
      status,
      revision: detail.revision,
      names: ProductNameExtensions.listed(locales),
      previewUrl,
      sizes,
      stock,
      madeToOrder,
      availability,
    };
  },

  /** Applies the quantities and switches changed since `base` to the stored row, size by size. */
  merge<T extends StockFacts>(base: StockFacts, mine: StockFacts, theirs: T): T {
    const edited = !MergeExtensions.same(quantities(base.stock), quantities(mine.stock));
    const tracked = (edited ? mine.stock : theirs.stock) !== null;
    const quantity = (size: string) => {
      if (theirs.stock === null) return mine.stock?.[size] ?? 0;
      if (mine.stock === null) return theirs.stock[size] ?? 0;
      return MergeExtensions.pick(base.stock?.[size] ?? 0, mine.stock[size] ?? 0, theirs.stock[size] ?? 0);
    };
    return {
      ...MergeExtensions.copy(theirs),
      stock: tracked ? Object.fromEntries(theirs.sizes.map((size) => [size, quantity(size)])) : null,
      madeToOrder: MergeExtensions.pick(base.madeToOrder, mine.madeToOrder, theirs.madeToOrder),
    };
  },

  /** The facts two versions disagree on; a quantity the right side no longer offers counts too. */
  differences(left: StockRow, right: StockRow): StockDifference[] {
    const out: StockDifference[] = [];
    if ((left.stock === null) !== (right.stock === null))
      out.push({
        key: 'tracked',
        field: 'tracked',
        size: null,
        mine: left.stock !== null,
        theirs: right.stock !== null,
      });
    for (const size of new Set([...left.sizes, ...right.sizes])) {
      const mine = left.stock?.[size] ?? null;
      const theirs = right.stock?.[size] ?? null;
      const untracked = right.stock === null && right.sizes.includes(size);
      if (mine === null || untracked || mine === theirs) continue;
      out.push({ key: `size.${size}`, field: 'size', size, mine, theirs });
    }
    if (left.madeToOrder !== right.madeToOrder)
      out.push({
        key: 'madeToOrder',
        field: 'madeToOrder',
        size: null,
        mine: left.madeToOrder,
        theirs: right.madeToOrder,
      });
    return out;
  },
} as const;
