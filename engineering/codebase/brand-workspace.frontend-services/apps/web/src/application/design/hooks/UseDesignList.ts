import { computed, readonly, shallowRef, watch, type MaybeRefOrGetter } from 'vue';

import { useDebouncedValue } from '@wod-sdk-beta/fe/foundation/async';
import { LoadMoreState, LoadMoreStateExtensions, useLoadMore } from '@wod-sdk-beta/fe/foundation/virtualization';
import { useRefresh } from '@wod-sdk-beta/fe/query';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { serverPaging } from '@/application/common/ServerPaging';
import type { DesignKind, DesignSummary } from '@/domain/common/models/EditorModels';

/** @internal How long typing settles before the designs are searched (ms). */
const SearchDelayMs = 250;

/** @internal How many designs show before `Show more`. */
const FirstPageSize = 24;

/** Defines where a page shows the designs: the element whose direct children they are, and how it lays them out. */
export interface DesignListView {
  readonly list: MaybeRefOrGetter<HTMLElement | null>;
  readonly layout: 'list' | 'grid';
}

/** Manages the saved designs of one kind page by page, the last changed first, with their search. */
export function useDesignList(
  access: AccessControls,
  organizationId: string,
  kind: DesignKind,
  { list, layout }: DesignListView,
) {
  const search = shallowRef('');
  const searchText = useDebouncedValue(() => search.value.trim(), SearchDelayMs);
  const loader = useLoadMore<DesignSummary, number>({
    source: serverPaging((page, signal) =>
      access.api.getDesigns(organizationId, kind, { ...page, search: searchText.value }, signal),
    ),
    key: (design) => design.id,
    list,
    layout,
    query: searchText,
    firstPageSize: FirstPageSize,
    isWindowed: false,
  });
  /** How many designs there are in all, `null` until it is known; a search counts what it finds and keeps the last. */
  const total = shallowRef<number | null>(null);
  watch(
    loader.total,
    (count) => {
      if (!searchText.value) total.value = count ?? total.value;
    },
    { flush: 'sync' },
  );
  const { refresh, refreshing } = useRefresh(loader.refresh);
  return {
    loader,
    designs: loader.items,
    search,
    /** The search the list shows; typing settles before it follows. */
    searchText,
    total: readonly(total),
    /** The list answered at least once for the current search. */
    isLoaded: computed(() => LoadMoreStateExtensions.isSettled(loader.state.value)),
    /** The list is being read as a whole; what it showed stays up when it is read again. */
    loading: computed(() => loader.state.value === LoadMoreState.FirstLoad || refreshing.value),
    refresh,
  };
}
