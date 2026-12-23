import { computed, watch } from 'vue';

import type { ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { PriceRowExtensions } from '../../domain/catalogue/PriceRowExtensions';
import { QuantityBand } from '../../domain/catalogue/PricingExtensions';
import { useIdentitySession } from '../common/UseIdentitySession';
import { useRecoveryCopy, type RecoveryCopyControls } from '../common/UseRecoveryCopy';
import type { PriceSheetControls, TypedPrice } from './UsePriceSheet';
import type { useProductList } from './UseProductList';

/** A stored value as typed prices; an entry that is not their shape is left out. */
function readPrices(stored: unknown): TypedPrice[] {
  if (!Array.isArray(stored)) return [];
  return (
    (stored as Partial<TypedPrice>[])
      .filter(
        (entry): entry is TypedPrice =>
          typeof entry?.productId === 'string' &&
          typeof entry.value === 'number' &&
          Object.values(QuantityBand).some((band) => band === entry.band),
      )
      // A copy that names no earlier price counts as typed over none, so any stored one asks for the choice.
      .map((entry) => ({ ...entry, over: typeof entry.over === 'number' ? entry.over : null }))
  );
}

/** Manages the prices kept past a visit or a session: none is saved before the person says so. */
export function usePriceRecovery(
  sheet: PriceSheetControls,
  list: Pick<ReturnType<typeof useProductList>, 'loaded' | 'products'>,
): Omit<RecoveryCopyControls<TypedPrice[]>, 'open'> {
  const rowOf = (id: string): ProductSummary | undefined => list.products.value.find((row) => row.id === id);
  const { canEdit } = useIdentitySession();
  const copy = useRecoveryCopy<TypedPrice[]>({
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
    restore(kept) {
      for (const price of kept) {
        const row = rowOf(price.productId);
        if (row) sheet.restore(row, price);
      }
    },
  });
  watch(list.loaded, (loaded) => {
    if (loaded) copy.open('prices');
  });
  return {
    /** The copy of an earlier visit; else the prices this page left unsaved, while the person is signed in. */
    offered: computed(() => {
      if (copy.offered.value) return copy.offered.value;
      return canEdit.value && sheet.held.value.length ? sheet.held.value : null;
    }),
    restore: () => (copy.offered.value ? copy.restore() : sheet.saveHeld()),
    discard: () => (copy.offered.value ? copy.discard() : sheet.discardHeld()),
  };
}
