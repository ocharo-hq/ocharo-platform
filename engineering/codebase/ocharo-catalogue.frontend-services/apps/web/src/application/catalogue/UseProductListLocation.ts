import { watch } from 'vue';
import { useRoute, useRouter, type LocationQuery } from 'vue-router';
import type { ProductFilter } from '../../domain/catalogue/CatalogueModels';

/** The products list's path. */
export const ProductListPath = '/';

/** @internal The query key each of the list's filters is written under. */
const FilterQueryKeys = [
  ['q', 'q'],
  ['garmentType', 'type'],
  ['status', 'status'],
] as const;

/** Reads the list's filters from its address; an absent one is blank. */
export function filterFromQuery(query: LocationQuery): ProductFilter {
  return Object.fromEntries(
    FilterQueryKeys.map(([field, key]) => {
      const value = query[key];
      return [field, typeof value === 'string' ? value : ''] as const;
    }),
  ) as ProductFilter;
}

function queryFromFilter(filter: ProductFilter): Record<string, string> {
  return Object.fromEntries(
    FilterQueryKeys.flatMap(([field, key]) => {
      const value = filter[field];
      return value ? [[key, value] as const] : [];
    }),
  );
}

/** Keeps the list's filters and its address in step, so Back, a reload or a shared link shows the same list. */
export function useProductListAddress(filter: ProductFilter): void {
  const route = useRoute();
  const router = useRouter();
  const path = route.path;
  let written = JSON.stringify(queryFromFilter(filterFromQuery(route.query)));
  watch(
    () => JSON.stringify(queryFromFilter(filter)),
    (next) => {
      if (route.path !== path || next === written) return;
      written = next;
      void router.replace({ path, query: JSON.parse(next) as Record<string, string>, hash: route.hash });
    },
  );
  watch(
    () => route.query,
    (query) => {
      // A departure changes the query first; the list keeps its filters for it.
      if (route.path !== path) return;
      const next = JSON.stringify(queryFromFilter(filterFromQuery(query)));
      if (next === written) return;
      written = next;
      Object.assign(filter, filterFromQuery(query));
    },
  );
}

/** Manages the way back from a product to the list it was opened from. */
export function useProductListReturn() {
  const router = useRouter();

  /** The list's address when it is the history entry behind this one. */
  function behind(): string | null {
    const back = router.options.history.state.back;
    return typeof back === 'string' && router.resolve(back).path === ProductListPath ? back : null;
  }

  return {
    /** Whether the list is what this place was opened from. */
    openedFromList: () => behind() !== null,
    /** The list's address as it was left, else the plain list. */
    href: () => router.resolve(behind() ?? ProductListPath).href,
    /** Steps back to the list as it was left, scroll included, else opens it. */
    async close() {
      if (behind()) router.back();
      else await router.push(ProductListPath);
    },
  };
}
