import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue';
import { fieldErrors, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';
import type { BulkResult, ProductFilter, ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { catalogueApi, describeFailure, describeRefusal } from '../../integration/catalogue';
import { useCatalogueStore } from './CatalogueStore';
import { useUiLocale } from '../shared/UseUiLocale';

/** Defines the price band a bulk change applies to. */
export const PriceBand = {
  /** Refers to every band. */
  All: '',
  /** Refers to the single-piece band. */
  Retail: 'retail',
  /** Refers to the quantity band. */
  Wholesale: 'wholesale',
} as const;

export type PriceBand = (typeof PriceBand)[keyof typeof PriceBand];

/** The unit a bulk price change rounds to (UZS). */
export const BulkPriceRoundToUzs = 1000;

/** Represents what a bulk command left unchanged, in the server's words. */
export interface BulkRefusals {
  /** How many products the command did change. */
  readonly changed: number;
  readonly items: readonly string[];
}

/** A filter without its empty members. */
function withoutBlanks(filter: ProductFilter): ProductFilter {
  return Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== '')) as ProductFilter;
}

/** Loads the product grid for the current filters and runs bulk commands; `seed` shows rows read earlier at once. */
export function useProductList(initial: ProductFilter = {}, seed: readonly ProductSummary[] | null = null) {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const filter = reactive<ProductFilter>({ ...initial });
  const products = shallowRef<ProductSummary[]>(seed ? [...seed] : []);
  const shownFilter = shallowRef<ProductFilter>(withoutBlanks(initial));
  const loading = ref(false);
  const pending = ref<string | null>(null);
  const loadFailed = ref(false);
  const loaded = ref(seed !== null);
  const selected = ref<Set<string>>(new Set());
  const refusals = shallowRef<BulkRefusals | null>(null);
  let controller: AbortController | null = null;
  let debounce: ReturnType<typeof setTimeout> | undefined;

  async function load() {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    loading.value = true;
    loadFailed.value = false;
    const clean = withoutBlanks(filter);
    const result = await catalogueApi.listProducts(clean, signal);
    if (signal.aborted) return;
    loading.value = false;
    if (result.ok) {
      shownFilter.value = clean;
      products.value = result.value;
      loaded.value = true;
      selected.value = new Set([...selected.value].filter((id) => result.value.some((p) => p.id === id)));
    } else {
      loadFailed.value = true;
      store.fail(describeFailure(result.failure, t));
    }
  }

  watch(
    () => ({ ...filter }),
    () => {
      clearTimeout(debounce);
      debounce = setTimeout(load, 180);
    },
  );
  onScopeDispose(() => {
    controller?.abort();
    clearTimeout(debounce);
  });

  function toggle(id: string) {
    const next = new Set(selected.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected.value = next;
  }

  /** Why a bulk command did not run, in the server's words when it refused the request itself. */
  function bulkFailure(failure: ApiFailure) {
    const conflict =
      failure.status === 409
        ? t('A product changed elsewhere while this ran. The list was read again; check it before applying again.')
        : undefined;
    return describeRefusal(failure, t, conflict);
  }

  async function bulk(key: string, what: string, send: () => Promise<Result<BulkResult, ApiFailure>>) {
    if (pending.value) return;
    pending.value = key;
    refusals.value = null;
    try {
      const result = await send();
      if (!result.ok) {
        // A refusal may name each product in the problem's field errors.
        const items = Object.entries(fieldErrors(result.failure)).flatMap(([subject, messages]) =>
          messages.map((message) => `${subject}: ${message}`),
        );
        if (items.length) refusals.value = { changed: 0, items };
        else store.fail(bulkFailure(result.failure));
        if (items.length || result.failure.status === 409) await load();
        return;
      }
      const { changed, skipped = [] } = result.value;
      if (skipped.length) refusals.value = { changed, items: skipped };
      if (changed || !skipped.length)
        store.succeed(t('{action}: updated {count} products.', { action: t(what), count: changed }));
      else store.notice.value = null;
      await load();
    } finally {
      pending.value = null;
    }
  }

  return {
    filter,
    shownFilter,
    products,
    loading,
    pending,
    loadFailed,
    loaded,
    selected,
    refusals,
    selectedCount: computed(() => selected.value.size),
    load,
    toggle,
    selectAll() {
      selected.value = new Set(products.value.map((p) => p.id));
    },
    clearSelection() {
      selected.value = new Set();
    },
    clearRefusals() {
      refusals.value = null;
    },
    setStatus: (status: string) =>
      bulk(`status:${status}`, 'Status', () => catalogueApi.bulkStatus([...selected.value], status)),
    adjustPrices: (mode: 'percent' | 'add', value: number, roundTo: number, tier: 'retail' | 'wholesale' | null) =>
      bulk('prices', 'Prices', () => catalogueApi.bulkPricing([...selected.value], mode, value, roundTo, tier)),
    async duplicate(id: string) {
      if (pending.value) return null;
      pending.value = `duplicate:${id}`;
      try {
        const result = await catalogueApi.duplicateProduct(id);
        if (!result.ok) {
          store.fail(describeFailure(result.failure, t));
          return null;
        }
        store.succeed(t('Created {product} as a draft.', { product: result.value.document.id }));
        await load();
        return result.value.document.id;
      } finally {
        pending.value = null;
      }
    },
  };
}
