import { watch } from 'vue';

import type { ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { PriceRowExtensions } from '../../domain/catalogue/PriceRowExtensions';
import { QuantityBand } from '../../domain/catalogue/PricingExtensions';
import { useRecoveryCopy, type RecoveryCopyControls } from '../common/UseRecoveryCopy';
import type { PriceSheetControls, TypedPrice } from './UsePriceSheet';
import type { useProductList } from './UseProductList';

/** A stored value as typed prices; an entry that is not their shape is left out. */
function readPrices(stored: unknown): TypedPrice[] {
  if (!Array.isArray(stored)) return [];
  return (stored as Partial<TypedPrice>[]).filter(
    (entry): entry is TypedPrice =>
      typeof entry?.productId === 'string' &&
      typeof entry.value === 'number' &&
      Object.values(QuantityBand).some((band) => band === entry.band),
  );
}

/** Manages this tab's copy of the prices typed but not stored, which opens with the list's first read. */
export function usePriceRecovery(
  sheet: PriceSheetControls,
  list: Pick<ReturnType<typeof useProductList>, 'loaded' | 'products'>,
): Omit<RecoveryCopyControls<TypedPrice[]>, 'open'> {
  const rowOf = (id: string): ProductSummary | undefined => list.products.value.find((row) => row.id === id);
  const { offered, open, restore, discard } = useRecoveryCopy<TypedPrice[]>({
    edits() {
      const typed = sheet.typed();
      return typed.length ? typed : null;
    },
    read(stored) {
      const kept = readPrices(stored).filter(({ productId, band, value }) => {
        const row = rowOf(productId);
        return row !== undefined && PriceRowExtensions.priceOf(row, band) !== value;
      });
      return kept.length ? kept : null;
    },
    /** Types each price into its cell again and leaves it, so it is saved as any other is. */
    restore(kept) {
      for (const { productId, band, value } of kept) {
        const row = rowOf(productId);
        if (row) sheet.commit(row, band, value);
      }
    },
  });
  watch(list.loaded, (loaded) => {
    if (loaded) open('prices');
  });
  return { offered, restore, discard };
}
