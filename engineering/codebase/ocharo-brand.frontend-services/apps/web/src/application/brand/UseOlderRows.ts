import { computed, ref, shallowRef, watch } from 'vue';
import { BrandPageSize } from '../../domain/brand/BrandModels';

/** Manages a list's rows beyond its first page, read a page at a time; a new newest row starts it over. */
export function useOlderRows<T>(
  first: () => readonly T[],
  position: (row: T) => number,
  read: (before: number) => Promise<T[] | null>,
) {
  const older = shallowRef<readonly T[]>([]);
  const isExhausted = ref(false);
  const isLoading = ref(false);
  const newest = computed(() => {
    const row = first()[0];
    return row === undefined ? null : position(row);
  });
  watch(newest, () => {
    older.value = [];
    isExhausted.value = false;
  });

  /** Reads the page below the last row shown. */
  async function showMore(): Promise<void> {
    const last = older.value.at(-1) ?? first().at(-1);
    if (last === undefined || isLoading.value) return;
    const startedAt = newest.value;
    isLoading.value = true;
    try {
      const page = await read(position(last));
      // A newer row arrived meanwhile: this page no longer joins the first one.
      if (!page || newest.value !== startedAt) return;
      older.value = [...older.value, ...page];
      isExhausted.value = page.length < BrandPageSize;
    } finally {
      isLoading.value = false;
    }
  }

  return {
    rows: computed(() => [...first(), ...older.value]),
    hasMore: computed(() => first().length >= BrandPageSize && !isExhausted.value),
    isLoading,
    showMore,
  };
}
