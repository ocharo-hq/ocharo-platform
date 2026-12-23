import { useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import type { CollectionDetail, ProductFilter, ProductSummary } from '../../domain/catalogue/CatalogueModels';

/** Represents the product grid as it was last read. */
export interface ProductListSnapshot {
  readonly filter: ProductFilter;
  readonly products: readonly ProductSummary[];
  readonly collections: readonly CollectionDetail[];
}

/** @internal The grid's entry in the session-bound query cache. */
const SnapshotKey = ['catalogue', 'product-list'] as const;

/** Manages the last read grid, so it can be shown again without reading; a sign-out clears it with the cache. */
export function useProductListSnapshot() {
  const cache = useQueryCache();
  // An observer that never fetches keeps the entry for as long as a product stays open over the list.
  useAppQuery({ key: SnapshotKey, queryFn: async () => ResultExtensions.ok(null), enabled: false });
  const latest = () => cache.get<ProductListSnapshot>(SnapshotKey) ?? null;
  return {
    /** The last read grid whatever its filter, or null. */
    latest,
    /** The grid read with `filter`, or null. */
    read(filter: ProductFilter): ProductListSnapshot | null {
      const kept = latest();
      return kept && isSameFilter(kept.filter, filter) ? kept : null;
    },
    write(snapshot: ProductListSnapshot) {
      cache.set(SnapshotKey, snapshot);
    },
  };
}

function isSameFilter(one: ProductFilter, other: ProductFilter): boolean {
  const keys = new Set([...Object.keys(one), ...Object.keys(other)]) as Set<keyof ProductFilter>;
  return [...keys].every((key) => (one[key] ?? '') === (other[key] ?? ''));
}
