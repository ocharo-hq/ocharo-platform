import { watch, type WatchSource } from 'vue';

import type { UseAppQueryReturn } from '@wod-sdk-beta/fe/query';

/** What this hook needs of a query. */
type OpenedQuery = Pick<UseAppQueryReturn<unknown>, 'loading' | 'isRefreshing' | 'refetch'>;

/** Reads again whenever `opened` names something new, unless opening already did or `isRecent` holds the answer. */
export function useReadOnOpen<TQuery extends OpenedQuery>(
  opened: WatchSource<unknown>,
  queries: readonly TQuery[],
  isRecent: (query: TQuery) => boolean = () => false,
): void {
  watch(
    opened,
    (current) => {
      if (!current) return;
      for (const query of queries)
        if (!query.loading.value && !query.isRefreshing.value && !isRecent(query)) void query.refetch();
    },
    { immediate: true, flush: 'post' },
  );
}
