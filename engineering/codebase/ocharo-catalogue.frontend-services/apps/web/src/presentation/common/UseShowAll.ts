import { computed, nextTick, shallowRef } from 'vue';

/** Manages a list that shows its first items and the rest on request, whose first new item then takes the focus. */
export function useShowAll<T>(items: () => ReadonlyArray<T>, first: number, list: () => HTMLElement | null) {
  const isWhole = shallowRef(false);
  return {
    shown: computed(() => (isWhole.value ? items() : items().slice(0, first))),
    /** Shows every item; the button that asked for them goes with it. */
    async showAll(): Promise<void> {
      isWhole.value = true;
      await nextTick();
      const next = list()?.children[first];
      if (next instanceof HTMLElement) next.focus();
    },
  };
}
