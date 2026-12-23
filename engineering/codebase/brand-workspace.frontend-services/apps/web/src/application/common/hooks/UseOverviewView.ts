import { readonly, ref, type Ref } from 'vue';

import { localStorageStorageBroker, type StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

/** Where this browser remembers the Overview view. @internal */
const OverviewViewKey = 'brand-workspace.overview-view.v1';

/** Remembers only the Overview view in this browser, never business data; `select` reports a refused write. */
export function useOverviewView<T extends string>(
  views: readonly T[],
  initial: T,
  broker: StorageBroker = localStorageStorageBroker,
) {
  const stored = broker.read<unknown>(OverviewViewKey);
  const view = ref(views.find((item) => item === stored) ?? initial) as Ref<T>;
  /** Shows `next` and returns whether this browser remembered it. */
  function select(next: T): boolean {
    view.value = next;
    return broker.write(OverviewViewKey, next);
  }
  return { view: readonly(view) as Readonly<Ref<T>>, select };
}
